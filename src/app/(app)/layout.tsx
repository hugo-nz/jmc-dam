import { Suspense } from "react";
import { Brand, Nav } from "@/components/nav";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-8 px-6 py-3">
          <Brand />
          <Suspense fallback={<div className="flex-1" />}>
            <Nav />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl px-6 py-8">
        <Suspense fallback={<p className="text-sm text-neutral-500">Loading…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}
