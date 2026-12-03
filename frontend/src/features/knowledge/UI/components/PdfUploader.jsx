import { useRef, useState } from 'react';
import { FileUp, Upload } from 'lucide-react';
import { ErrorMessage, Spinner } from '../../../auth/UI/components/Feedback.jsx';

const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024;

export function PdfUploader({ uploading, uploadProgress, uploadPhase, uploadError, onUpload, onClearError }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState(null);

  function handleFile(file) {
    if (!file || uploading) return;
    setValidationError(null);
    onClearError?.();

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setValidationError('Please select a valid PDF file (.pdf).');
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setValidationError('PDF file size must not exceed 10 MB.');
      return;
    }
    onUpload(file);
  }

  function handleInputChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    handleFile(file);
  }

  function handleDragOver(event) {
    event.preventDefault();
    if (!uploading) setDragging(true);
  }

  function handleDragLeave(event) {
    event.preventDefault();
    setDragging(false);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    handleFile(file);
  }

  const displayedError = validationError || uploadError;

  return (
    <section aria-label="Upload PDF document" className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? 'border-forest bg-sage/60' : 'border-field-line bg-field'
        }`}
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-sage text-forest">
          {uploading ? <Spinner className="size-5" /> : <FileUp size={22} />}
        </span>

        <h2 className="mt-4 font-display text-lg font-semibold text-ink">
          {uploading
            ? uploadPhase === 'processing'
              ? 'Extracting text & indexing vectors...'
              : `Uploading PDF (${uploadProgress}%)`
            : 'Drop a PDF here to add to your Knowledge Hub'}
        </h2>

        <p className="mt-2 max-w-md text-xs leading-5 text-muted">
          Downbot extracts text, splits it into semantic chunks, and indexes it privately for your account. Maximum file size: 10 MB.
        </p>

        {uploading && (
          <div className="mt-5 w-full max-w-xs" role="progressbar" aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-2 w-full overflow-hidden rounded-full bg-sage">
              <div
                className="h-full rounded-full bg-forest transition-all duration-200"
                style={{ width: `${uploadPhase === 'processing' ? 100 : uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleInputChange}
          disabled={uploading}
          className="sr-only"
          aria-label="Choose PDF file"
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="button-primary mt-6 min-h-11 px-5 py-2.5 text-xs"
        >
          <Upload size={15} />
          {uploading ? 'Processing...' : 'Select PDF file'}
        </button>
      </div>

      {displayedError && (
        <div className="mt-4">
          <ErrorMessage>{displayedError}</ErrorMessage>
        </div>
      )}
    </section>
  );
}
