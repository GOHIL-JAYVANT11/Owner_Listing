import React, { useEffect, useState } from 'react';
import { formatNumberForDisplay } from '../utils/phone';

const formatCountdown = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const OtpDialog = ({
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
  onVerify,
  onResend,
  onEditNumber,
  onClose,
}) => {
  const [otp, setOtp] = useState('');

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isVerifying) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVerifying, onClose]);

  // A dead code cannot be fixed by guessing again - the only way out is Resend.
  const needsFreshCode = mustResend || isExpired;
  const canVerify = otp.length === 6 && !isVerifying && !needsFreshCode;
  const canResend = !isSending && !isVerifying && resendIn === 0;

  const handleChange = (e) => {
    setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    // Also guards against a double submit burning an attempt.
    if (!canVerify) return;
    onVerify(otp);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={isVerifying ? undefined : onClose}
      />

      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="otp-modal-title"
        className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl border border-gray-100 p-6 animate-fade-in-up"
      >
        <div className="flex items-start gap-4">
          <div className="flex-shrink-0 w-12 h-12 rounded-full bg-indigo-50 flex items-center justify-center">
            <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"></path>
            </svg>
          </div>
          <div className="flex-1">
            <h3 id="otp-modal-title" className="text-lg font-bold text-gray-800">
              Verify your mobile number
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              We sent a 6-digit code to{' '}
              <span className="font-semibold text-gray-700 whitespace-nowrap">
                +91 {formatNumberForDisplay(number)}
              </span>
            </p>
            <button
              type="button"
              onClick={onEditNumber}
              disabled={isVerifying}
              className="mt-1 text-sm text-indigo-600 font-medium underline decoration-indigo-200 hover:decoration-indigo-600 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Edit number
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6">
          <label htmlFor="otp-input" className="text-sm font-semibold text-gray-700 block mb-2">
            Enter OTP
          </label>
          <input
            id="otp-input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={otp}
            onChange={handleChange}
            disabled={isVerifying || needsFreshCode}
            placeholder="------"
            aria-invalid={message?.type === 'error'}
            aria-describedby="otp-message"
            className={`w-full px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] indent-[0.5em] border rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all
              ${isVerifying || needsFreshCode ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-gray-50 hover:bg-white text-gray-900'}
              ${message?.type === 'error' ? 'border-red-400 bg-red-50' : 'border-gray-200'}
            `}
          />

          <div id="otp-message" className="mt-2 min-h-[2.5rem] text-sm" aria-live="polite">
            {message && (
              <p className={message.type === 'error' ? 'text-red-600' : 'text-gray-500'}>
                {message.text}
              </p>
            )}
            {typeof attemptsLeft === 'number' && attemptsLeft > 0 && (
              <p className="text-red-500 text-xs mt-0.5">
                {attemptsLeft} {attemptsLeft === 1 ? 'attempt' : 'attempts'} left
              </p>
            )}
            {needsFreshCode && (
              <p className="text-gray-600 text-xs mt-0.5">
                Request a new code to continue.
              </p>
            )}
            {!needsFreshCode && hasExpiry && expiresIn > 0 && (
              <p className="text-gray-400 text-xs mt-0.5">
                Code expires in {formatCountdown(expiresIn)}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canVerify}
            className="mt-2 w-full px-5 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-200 hover:shadow-xl transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2"
          >
            {isVerifying && (
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
              </svg>
            )}
            <span>{isVerifying ? 'Verifying...' : 'Verify & Submit'}</span>
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isVerifying}
            className="text-sm font-medium text-gray-500 hover:text-gray-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onResend}
            disabled={!canResend}
            className={`text-sm font-semibold transition-all
              ${canResend
                ? `text-indigo-600 hover:text-indigo-700 underline decoration-indigo-200 hover:decoration-indigo-600 ${needsFreshCode ? 'animate-pulse' : ''}`
                : 'text-gray-400 cursor-not-allowed'
              }`}
          >
            {isSending
              ? 'Sending...'
              : resendIn > 0
                ? `Resend in ${formatCountdown(resendIn)}`
                : 'Resend OTP'}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Keyed on `round` so every fresh OTP remounts the dialog: the input clears and
 * autoFocus fires again without any effect having to reach into it.
 */
const OtpModal = ({ isOpen, round, ...props }) => {
  if (!isOpen) return null;
  return <OtpDialog key={round} {...props} />;
};

export default OtpModal;
