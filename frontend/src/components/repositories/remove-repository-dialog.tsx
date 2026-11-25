import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

type RemoveRepositoryDialogProps = {
  open: boolean;
  repositoryName: string;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
};

export default function RemoveRepositoryDialog({
  open,
  repositoryName,
  deleting,
  error,
  onClose,
  onConfirm,
}: RemoveRepositoryDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24180f]/55 px-4 py-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-repository-title"
        aria-describedby="remove-repository-description"
        className="w-full max-w-[480px] overflow-hidden rounded-xl border border-[#c49b5e] text-[#493321] shadow-[0_12px_40px_rgba(45,28,12,0.3)]"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="flex items-start justify-between border-b border-[#c9ad7d]/80 px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle size={19} className="text-[#9b5939]" />
              <h2
                id="remove-repository-title"
                className="font-serif text-xl font-semibold"
              >
                Remove repository?
              </h2>
            </div>

            <p
              id="remove-repository-description"
              className="mt-2 text-sm leading-6 text-[#806d54]"
            >
              You are about to stop tracking this project in your workspace.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Close dialog"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#806d54] transition-colors hover:bg-[#ead5ad]/70 hover:text-[#493321] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5">
          <p className="font-serif text-sm font-semibold text-[#493321]">
            {repositoryName}
          </p>

          <div className="mt-4 rounded-lg border border-[#c49b5e]/80 bg-[#fff4df]/50 p-4">
            <p className="font-serif text-xs font-semibold text-[#493321]">
              The following changes will happen:
            </p>

            <ul className="mt-3 space-y-2 font-serif text-xs leading-5 text-[#745c42]">
              <li>
                <strong>Tracked issues:</strong> All issues linked to this
                repository will be deleted from your workspace.
              </li>
              <li>
                <strong>Tracked pull requests:</strong> All linked pull request
                records will be deleted.
              </li>
              <li>
                <strong>Contribution notes:</strong> Your notes will be retained
                but detached from this repository.
              </li>
              <li>
                <strong>Activity history:</strong> Activity records will be
                retained but detached from this repository.
              </li>
            </ul>
          </div>

          <p className="mt-4 font-serif text-xs leading-5 text-[#745c42]">
            This will not delete or modify the original project on GitHub or
            GitLab.
          </p>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-[#b96d54]/50 bg-[#f7dfd0]/80 px-3 py-2 text-xs leading-5 text-[#963f32]"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-[#c9ad7d]/80 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="min-h-10 cursor-pointer rounded-md px-4 font-serif text-xs font-semibold text-[#745c42] transition-colors hover:bg-[#ead5ad]/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-[#914b36] bg-[#984e38] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#803d2d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {deleting ? (
              <>
                <LoaderCircle size={15} className="animate-spin" />
                Removing...
              </>
            ) : (
              'Remove from workspace'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
