import { useCallback, useEffect, useRef, useState } from 'react';
import { sendOtp, verifyOtp } from '../utils/api';
import { normalizeNumber } from '../utils/phone';

const FALLBACK_ERROR = 'Something went wrong. Please try again.';

/**
 * Owns the mobile verification flow: sending the OTP, verifying it, and holding
 * the resulting verifyToken.
 *
 * The token is kept in memory only (never localStorage/sessionStorage) and is
 * bound to the number it was issued for - `tokenFor()` hands it back only when
 * the number still matches, so editing the number silently invalidates it.
 */
export default function useOtpVerification() {
  const [isOpen, setIsOpen] = useState(false);
  const [number, setNumber] = useState('');
  const [token, setToken] = useState(null); // { value, number }

  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const [message, setMessage] = useState(null); // { type: 'info' | 'error', text }
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [mustResend, setMustResend] = useState(false);

  // Absolute deadlines rather than a decrementing counter: mobile browsers
  // throttle timers in background tabs, and an OTP can easily sit for 10 minutes.
  const [deadlines, setDeadlines] = useState({ resendAt: 0, expiresAt: 0 });
  const [now, setNow] = useState(() => Date.now());

  // Bumped on every successful send so the modal knows to clear + refocus.
  const [round, setRound] = useState(0);

  const afterVerifyRef = useRef(null);
  const sendingRef = useRef(false);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [isOpen]);

  const resendIn = Math.max(0, Math.ceil((deadlines.resendAt - now) / 1000));
  const expiresIn = Math.max(0, Math.ceil((deadlines.expiresAt - now) / 1000));
  const hasExpiry = deadlines.expiresAt > 0;
  const isExpired = hasExpiry && expiresIn === 0;

  /**
   * Fires /otp/send. Only ever called from a user action (submit / resend) -
   * a failed send is never retried on its own, each one is a paid SMS.
   */
  const requestOtp = useCallback(async (rawNumber) => {
    // A send is already in flight - swallow the click rather than paying for a
    // second SMS.
    if (sendingRef.current) return { ok: false, status: 0, message: null, skipped: true };

    const target = normalizeNumber(rawNumber);
    sendingRef.current = true;
    setIsSending(true);
    setMessage(null);

    try {
      const { ok, status, data } = await sendOtp(target);
      const text = data.message || (ok ? `OTP sent to ${target}` : FALLBACK_ERROR);

      if (ok) {
        const startedAt = Date.now();
        const resendAfter = Number(data.resendAfterSeconds) || 0;
        const expiresIn = Number(data.expiresInSeconds) || 0;

        setNumber(target);
        setMustResend(false);
        setAttemptsLeft(null);
        setNow(startedAt);
        setDeadlines({
          resendAt: resendAfter > 0 ? startedAt + resendAfter * 1000 : 0,
          // 0 means "unknown", not "already expired" - never lock the input on a
          // response that simply left the field out.
          expiresAt: expiresIn > 0 ? startedAt + expiresIn * 1000 : 0,
        });
        setMessage({ type: 'info', text });
        setRound((r) => r + 1);
        return { ok: true, status, message: text };
      }

      if (status === 429) {
        // Either the resend cooldown is still running (retryAfterSeconds) or the
        // hourly cap is spent. Either way an OTP was sent earlier, so the user
        // may still have a usable code - keep the modal usable and show why.
        const retryAfter = Number(data.retryAfterSeconds) || 0;
        setNumber(target);
        setNow(Date.now());
        if (retryAfter > 0) {
          setDeadlines((prev) => ({ ...prev, resendAt: Date.now() + retryAfter * 1000 }));
        }
        setMessage({ type: 'error', text });
        return { ok: false, status, message: text };
      }

      setMessage({ type: 'error', text });
      return { ok: false, status, message: text };
    } catch {
      setMessage({ type: 'error', text: FALLBACK_ERROR });
      return { ok: false, status: 0, message: FALLBACK_ERROR };
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }, []);

  /**
   * Kicks off verification for `rawNumber` and remembers what to run once the
   * OTP checks out, so the user does not have to press Submit a second time.
   * @param {string} rawNumber
   * @param {(verifyToken: string) => any} onVerified
   * @returns {Promise<{opened: boolean, message: string|null}>}
   */
  const start = useCallback(async (rawNumber, onVerified) => {
    if (sendingRef.current) return { opened: false, message: null };

    afterVerifyRef.current = onVerified || null;
    setToken(null);
    setAttemptsLeft(null);
    setMustResend(false);
    setDeadlines({ resendAt: 0, expiresAt: 0 });

    const result = await requestOtp(rawNumber);

    // 429 still means a code is out there, so the modal is worth opening.
    // 400 (bad number) / 502 (provider down) mean there is nothing to type.
    const opened = result.ok || result.status === 429;
    if (opened) setIsOpen(true);
    else afterVerifyRef.current = null;

    return { opened, message: result.message };
  }, [requestOtp]);

  /** Resend from inside the modal. */
  const resend = useCallback(() => requestOtp(number), [requestOtp, number]);

  /** Verifies the code and, on success, runs the queued submit with the token. */
  const verify = useCallback(async (otp) => {
    if (verifyingRef.current) return;

    verifyingRef.current = true;
    setIsVerifying(true);
    setMessage(null);

    try {
      const { ok, status, data } = await verifyOtp(number, otp);

      if (ok && data.verifyToken) {
        setToken({ value: data.verifyToken, number });
        setIsOpen(false);
        setMessage(null);

        const next = afterVerifyRef.current;
        afterVerifyRef.current = null;
        if (next) await next(data.verifyToken);
        return;
      }

      setMessage({ type: 'error', text: data.message || FALLBACK_ERROR });

      if (typeof data.attemptsLeft === 'number') {
        setAttemptsLeft(data.attemptsLeft);
        if (data.attemptsLeft <= 0) setMustResend(true);
      }

      // 429 = attempts burnt through; a 400 with no attemptsLeft means the code
      // expired or was never issued. Both need a fresh OTP, not another guess.
      if (status === 429 || (status === 400 && typeof data.attemptsLeft !== 'number')) {
        setMustResend(true);
        if (status === 429) setAttemptsLeft(0);
      }
    } catch {
      setMessage({ type: 'error', text: FALLBACK_ERROR });
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  }, [number]);

  /** Closes the modal and drops whatever was queued behind it. */
  const close = useCallback(() => {
    afterVerifyRef.current = null;
    setIsOpen(false);
    setMessage(null);
  }, []);

  /**
   * The token for `rawNumber`, or null if it was issued for a different number.
   * This is the guard that stops a listing going out under a number the user
   * edited after verifying.
   */
  const tokenFor = useCallback((rawNumber) => {
    if (!token) return null;
    return normalizeNumber(rawNumber) === token.number ? token.value : null;
  }, [token]);

  /** Drops the token as soon as the number field moves away from it. */
  const syncNumber = useCallback((rawNumber) => {
    const next = normalizeNumber(rawNumber);
    setToken((prev) => (prev && prev.number !== next ? null : prev));
  }, []);

  /** Full teardown, used after a listing is created. */
  const reset = useCallback(() => {
    afterVerifyRef.current = null;
    setIsOpen(false);
    setToken(null);
    setNumber('');
    setMessage(null);
    setAttemptsLeft(null);
    setMustResend(false);
    setDeadlines({ resendAt: 0, expiresAt: 0 });
  }, []);

  return {
    isOpen,
    number,
    message,
    attemptsLeft,
    mustResend,
    isExpired,
    hasExpiry,
    resendIn,
    expiresIn,
    isSending,
    isVerifying,
    round,
    isVerified: Boolean(token),
    start,
    resend,
    verify,
    close,
    tokenFor,
    syncNumber,
    reset,
  };
}
