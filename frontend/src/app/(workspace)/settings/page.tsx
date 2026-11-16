export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      <p className="text-[11px] font-medium uppercase tracking-[0.13em] text-[#777b73]">
        Workspace
      </p>

      <h1 className="mt-3 text-[30px] font-semibold tracking-[-0.04em]">
        Settings
      </h1>

      <p className="mt-2 text-sm leading-6 text-[#777b73]">
        Manage your personal contribution workspace.
      </p>

      <div className="mt-10 border border-[#e5e6df] bg-white p-6">
        <h2 className="text-sm font-semibold">Workspace preferences</h2>
        <p className="mt-2 text-sm text-[#777b73]">
          Your workspace preferences will appear here.
        </p>
      </div>
    </div>
  );
}
