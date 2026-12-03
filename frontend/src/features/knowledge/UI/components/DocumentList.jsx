import { AlertCircle, CheckCircle2, FileText, RotateCw, Trash2 } from 'lucide-react';
import { ErrorMessage, Spinner } from '../../../auth/UI/components/Feedback.jsx';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function StatusBadge({ status }) {
  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sage px-2.5 py-1 text-[11px] font-medium text-forest">
        <CheckCircle2 size={12} /> Ready
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-error-line bg-error-soft px-2.5 py-1 text-[11px] font-medium text-error">
        <AlertCircle size={12} /> Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sage/70 px-2.5 py-1 text-[11px] font-medium text-muted">
      <Spinner className="size-3" /> Processing
    </span>
  );
}

export function DocumentList({ documents, status, error, deletingIds, onRetry, onDelete }) {
  if (status === 'loading' && documents.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-8">
        <p role="status" className="flex items-center justify-center gap-2.5 py-6 text-sm text-muted">
          <Spinner className="size-4" /> Loading your documents...
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Uploaded documents" className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Indexed Documents</h2>
          <p className="mt-1 text-xs text-muted">
            {documents.length === 0
              ? 'No PDFs uploaded yet.'
              : `${documents.length} document${documents.length === 1 ? '' : 's'} in your Knowledge Hub`}
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-5 space-y-3">
          <ErrorMessage>{error}</ErrorMessage>
          {status === 'error' && (
            <button type="button" onClick={onRetry} className="button-secondary gap-2 px-4 text-xs">
              <RotateCw size={13} /> Try again
            </button>
          )}
        </div>
      )}

      {documents.length === 0 && status === 'ready' ? (
        <div className="rounded-xl border border-line bg-field px-6 py-10 text-center">
          <FileText size={26} className="mx-auto text-muted opacity-70" />
          <p className="mt-3 text-sm font-medium text-ink">Your Knowledge Hub is empty</p>
          <p className="mt-1 text-xs text-muted">Upload a PDF above to start asking Downbot questions about your documents.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {documents.map((doc) => {
            const deleting = deletingIds.includes(doc.id);
            return (
              <li key={doc.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-sage text-forest">
                    <FileText size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p className="truncate text-sm font-medium text-ink" title={doc.originalName}>
                        {doc.originalName}
                      </p>
                      <StatusBadge status={doc.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {formatBytes(doc.size)}
                      {doc.pageCount > 0 && ` • ${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}`}
                      {doc.chunkCount > 0 && ` • ${doc.chunkCount} chunks`}
                      {doc.createdAt && ` • Added ${new Date(doc.createdAt).toLocaleDateString()}`}
                    </p>
                    {doc.status === 'failed' && doc.errorMessage && (
                      <p className="mt-1 text-xs text-error">{doc.errorMessage}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => onDelete(doc.id)}
                  aria-label={`Delete ${doc.originalName}`}
                  title="Delete document"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 self-end rounded-lg border border-line px-3 py-2 text-xs font-medium text-muted transition-colors hover:border-error-line hover:bg-error-soft hover:text-error disabled:opacity-50 sm:self-center"
                >
                  {deleting ? <Spinner className="size-3.5" /> : <Trash2 size={14} />}
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
