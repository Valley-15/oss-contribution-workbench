import Image from 'next/image';

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <main
      className="flex min-h-screen items-center justify-center px-5 py-12"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="w-full max-w-[480px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/brand/oss-workbench-brand-mark.png"
            alt="Contribution Workbench"
            width={76}
            height={76}
            priority
            className="h-[76px] w-[76px] rounded-xl border border-[#9b713a]/60 object-cover shadow-sm"
          />

          <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight text-[#493321]">
            Contribution Workbench
          </h1>

          <p className="mt-2 font-serif text-sm italic text-[#806d54]">
            Your open-source workspace
          </p>
        </div>

        {children}

        <p className="mt-8 text-center font-serif text-xs italic text-[#806d54]">
          Built for thoughtful open-source work.
        </p>
      </div>
    </main>
  );
}
