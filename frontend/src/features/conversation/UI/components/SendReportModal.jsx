import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, X } from 'lucide-react';
import { ErrorMessage, Spinner } from '../../../auth/UI/components/Feedback.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SendReportModal({
  onClose,
  registeredEmail,
  status,
  error,
  documentUrl,
  deliveredEmail,
  onSubmit,
}) {
  const [recipientMode, setRecipientMode] = useState('registered');
  const [customEmail, setCustomEmail] = useState('');
  const [validationError, setValidationError] = useState(null);

  const isSending = status === 'sending';
  const isSuccess = status === 'success';

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSending) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSending, onClose]);

  function handleModeChange(mode) {
    setRecipientMode(mode);
    setValidationError(null);
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (isSending) return;

    if (recipientMode === 'custom') {
      const trimmed = customEmail.trim();
      if (!trimmed) {
        setValidationError('Enter a recipient email address.');
        return;
      }
      if (!EMAIL_PATTERN.test(trimmed)) {
        setValidationError('Enter a valid email address.');
        return;
      }
      setValidationError(null);
      onSubmit({ recipientMode: 'custom', customEmail: trimmed });
      return;
    }

    setValidationError(null);
    onSubmit({ recipientMode: 'registered' });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4"
      onClick={() => { if (!isSending) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-report-title"
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="send-report-title" className="font-display text-lg font-semibold text-ink">
              Send Research Report
            </h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              Create a Google Doc and email the latest research response.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            aria-label="Close modal"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sage disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {isSuccess ? (
          <div className="mt-5 space-y-5">
            <div role="status" className="rounded-xl bg-sage p-4 text-sm text-forest">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>Report delivered</span>
              </div>
              {deliveredEmail && (
                <p className="mt-1.5 text-xs leading-5 text-forest/90">
                  Sent to <span className="font-medium break-all">{deliveredEmail}</span>.
                </p>
              )}
              {documentUrl && (
                <a
                  href={documentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-link mt-3 inline-flex items-center gap-1.5 text-xs"
                >
                  View Google Doc
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="button-secondary px-4 text-sm">
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} noValidate className="mt-5 space-y-4">
            <fieldset disabled={isSending} className="space-y-3">
              <legend className="sr-only">Choose recipient email</legend>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  recipientMode === 'registered'
                    ? 'border-forest bg-sage/60'
                    : 'border-line bg-field hover:bg-sage/30'
                }`}
              >
                <input
                  type="radio"
                  name="recipientMode"
                  value="registered"
                  checked={recipientMode === 'registered'}
                  onChange={() => handleModeChange('registered')}
                  className="mt-1 accent-forest"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">Registered email</span>
                  <span className="mt-0.5 block break-all text-xs text-muted">
                    {registeredEmail || 'No registered email available'}
                  </span>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  recipientMode === 'custom'
                    ? 'border-forest bg-sage/60'
                    : 'border-line bg-field hover:bg-sage/30'
                }`}
              >
                <input
                  type="radio"
                  name="recipientMode"
                  value="custom"
                  checked={recipientMode === 'custom'}
                  onChange={() => handleModeChange('custom')}
                  className="mt-1 accent-forest"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">Custom email</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    Deliver the report to another email address
                  </span>
                </div>
              </label>

              {recipientMode === 'custom' && (
                <div className="pt-1">
                  <label htmlFor="custom-report-email" className="mb-1.5 block text-xs font-medium text-ink">
                    Recipient email address
                  </label>
                  <input
                    id="custom-report-email"
                    type="email"
                    value={customEmail}
                    onChange={(event) => {
                      setCustomEmail(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="recipient@example.com"
                    autoFocus
                    className="form-input"
                  />
                </div>
              )}
            </fieldset>

            <ErrorMessage>{validationError || error}</ErrorMessage>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSending}
                className="button-secondary px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSending || (recipientMode === 'registered' && !registeredEmail)}
                className="button-primary min-h-11 px-4 py-2 text-sm"
              >
                {isSending ? (
                  <>
                    <Spinner className="size-4" />
                    <span>Sending report...</span>
                  </>
                ) : (
                  'Send Report'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
