/**
 * Reduces a mobile number to its bare 10 digits so the same number typed with
 * different prefixes (+91 / 91 / 0) compares equal. The backend accepts all of
 * these, so the client has to normalise before deciding whether the verified
 * number still matches what is in the form.
 * @param {string} value
 * @returns {string}
 */
export const normalizeNumber = (value = '') => {
  const digits = String(value).replace(/\D/g, '');

  if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);

  return digits;
};

/**
 * True for a plausible Indian mobile number. Checked before calling /otp/send
 * so an obviously bad number never costs an SMS.
 * @param {string} value
 * @returns {boolean}
 */
export const isValidMobileNumber = (value) => /^[6-9]\d{9}$/.test(normalizeNumber(value));

/**
 * 9876543210 -> 98765 43210, for display inside the OTP modal.
 * @param {string} value
 * @returns {string}
 */
export const formatNumberForDisplay = (value = '') => {
  const digits = normalizeNumber(value);
  if (digits.length !== 10) return String(value);
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
};
