import Link from "next/link";

export default function NoAccess() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-xl font-semibold">You don&apos;t have access to that page</h1>
      <p className="text-sm text-neutral-500">Ask a DAM administrator if you need a different role.</p>
      <Link href="/" className="text-sm underline">Back to the library</Link>
    </main>
  );
}
