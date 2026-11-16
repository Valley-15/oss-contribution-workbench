import AppHeader from '@/components/layout/app-header';
import AppSidebar from '@/components/layout/app-sidebar';
import MobileNavigation from '@/components/layout/mobile-navigation';

export default function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen bg-[#f8f8f5] text-[#242722]">
      <AppSidebar />

      <div className="min-w-0 flex-1">
        <AppHeader />
        <main className="pb-20 md:pb-0">{children}</main>
      </div>

      <MobileNavigation />
    </div>
  );
}
