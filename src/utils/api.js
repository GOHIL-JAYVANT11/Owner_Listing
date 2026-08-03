import decryptResponse from './decrypt';

const API_BASE = import.meta.env.VITE_API_URL;

/**
 * Unwraps the `{ success, message, encrypted }` envelope the /owner endpoints
 * return. Error responses are encrypted too, so this runs on every status code.
 * @param {Response} response
 * @returns {Promise<object>} decrypted body, or {} if there was nothing to read
 */
const unwrapResponse = async (response) => {
  let body = null;

  try {
    body = await response.json();
  } catch {
    return {};
  }

  if (!body || typeof body !== 'object') return {};

  const encrypted = body.encrypted || (body.data && body.data.encrypted);
  if (!encrypted) return body;

  return decryptResponse(encrypted) || {};
};

/**
 * POSTs JSON and returns the decrypted body alongside the status, so callers can
 * branch on 400 / 429 / 401 and still show the message the backend wrote.
 * @param {string} path
 * @param {object} payload
 * @param {object} [extraHeaders]
 * @returns {Promise<{ok: boolean, status: number, data: object}>}
 */
const postJson = async (path, payload, extraHeaders = {}) => {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  });

  return {
    ok: response.ok,
    status: response.status,
    data: await unwrapResponse(response),
  };
};

/**
 * Sends an OTP to the given number. Every call costs a real SMS - never retry
 * this automatically.
 * @param {string} number - 10 digit number
 */
export const sendOtp = (number) => postJson('/owner/otp/send', { number });

/**
 * Exchanges an OTP for a short lived verifyToken.
 * @param {string} number
 * @param {string} otp - 6 digits
 */
export const verifyOtp = (number, otp) => postJson('/owner/otp/verify', { number, otp });

/**
 * Creates the listing. The endpoint is gated: without a live verifyToken it
 * answers 401 { verificationRequired: true }.
 * @param {object} payload
 * @param {string} verifyToken
 */
export const submitOwnerListing = (payload, verifyToken) =>
  postJson('/owner/owner-listing', payload, verifyToken ? { 'x-verify-token': verifyToken } : {});

/**
 * Uploads a single file to the server and returns the file metadata including URL.
 * @param {File} file - The file object to upload.
 * @returns {Promise<{originalName: string, url: string, type: string}>}
 */
export const uploadImage = async (file) => {
  const formData = new FormData();
  formData.append('images', file);

  try {
    const response = await fetch('https://api.probroker.in/cjidnvij/ceksfbuebijn/user/uploadImages', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Upload failed with status: ${response.status}`);
    }

    const responseData = await response.json();
    let data = responseData;

    // Handle encrypted response
    if (responseData.encrypted) {
      data = decryptResponse(responseData.encrypted);
    } else if (responseData.data && responseData.data.encrypted) {
      data = decryptResponse(responseData.data.encrypted);
    } else if (typeof responseData === 'string') {
      // Just in case the whole body is the encrypted string
      data = decryptResponse(responseData);
    }

    if (!data) {
      throw new Error('Failed to decrypt response');
    }

    // Ensure we have the url
    let fileUrl = null;
    let originalName = null;
    let type = "image";

    if (data.files && Array.isArray(data.files) && data.files.length > 0) {
        const fileData = data.files[0];
        fileUrl = fileData.url;
        originalName = fileData.originalName;
        type = fileData.type || "image";
    } else {
        // Fallback to previous structure just in case
        fileUrl = data.url || (data.data && data.data.url);
        originalName = data.originalName;
        type = data.type || "image";
    }
    
    if (!fileUrl) {
        console.error("No URL in response:", data);
        throw new Error('No URL returned from upload API');
    }

    return {
      originalName: originalName || file.name,
      url: fileUrl,
      type: type,
    };
  } catch (err) {
    console.error("Upload error:", err);
    throw err;
  }
};
