import { Link } from 'react-router';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { PageShell } from '../../../auth/UI/components/PageShell.jsx';
import { useKnowledgeHub } from '../../Hooks/useKnowledge.js';
import { PdfUploader } from '../components/PdfUploader.jsx';
import { DocumentList } from '../components/DocumentList.jsx';

export function KnowledgePage() {
  const {
    documents,
    status,
    error,
    uploading,
    uploadProgress,
    uploadPhase,
    uploadError,
    deletingIds,
    retry,
    upload,
    remove,
    clearUploadError,
  } = useKnowledgeHub();

  return (
    <PageShell
      headerAction={
        <Link to="/chat" className="button-secondary gap-2 px-4 text-xs">
          <ArrowLeft size={15} />
          Back to chat
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-[960px] space-y-6 py-6 sm:py-10">
        <div>
          <p className="eyebrow mb-3 flex items-center gap-2">
            <BookOpen size={13} /> Knowledge Hub
          </p>
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-1px] sm:text-4xl">
            Your private PDF knowledge base.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
            Upload PDF documents here so Downbot can search and cite them directly inside your conversations.
          </p>
        </div>

        <PdfUploader
          uploading={uploading}
          uploadProgress={uploadProgress}
          uploadPhase={uploadPhase}
          uploadError={uploadError}
          onUpload={upload}
          onClearError={clearUploadError}
        />

        <DocumentList
          documents={documents}
          status={status}
          error={error}
          deletingIds={deletingIds}
          onRetry={retry}
          onDelete={remove}
        />
      </div>
    </PageShell>
  );
}
