import { getDashboard } from "@/lib/dashboard";
import { getSession } from "@/lib/auth";
import { Suspense } from "react";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft", IN_REVIEW: "In review", APPROVED: "Approved",
  RESTRICTED: "Restricted", EXPIRED: "Expired", ARCHIVED: "Archived",
};

async function Library() {
  const session = await getSession();
  const { assets, expiringSoon } = await getDashboard();

  return (
    <main className="mx-auto w-full max-w-6xl p-8">
      <header className="mb-8 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Asset library</h1>
        <p className="text-sm text-neutral-500">
          Signed in as {session?.user.name} ({session?.user.role.toLowerCase().replace("_", " ")})
        </p>
      </header>
      <p className="mb-6 text-sm">
        {expiringSoon === 1 ? "1 rights record expires" : `${expiringSoon} rights records expire`} in the next 30 days.
      </p>
      <table className="w-full text-left text-sm">
        <thead className="border-b text-neutral-500">
          <tr><th className="py-2 pr-4">Title</th><th className="pr-4">Type</th><th className="pr-4">Status</th><th>Places used</th></tr>
        </thead>
        <tbody>
          {assets.map((a) => (
            <tr key={a.id} className="border-b">
              <td className="py-2 pr-4">{a.title}</td>
              <td className="pr-4">{a.type.toLowerCase()}</td>
              <td className="pr-4">{STATUS_LABEL[a.status]}</td>
              <td>{a._count.usages}</td>
            </tr>
          ))}
          {assets.length === 0 && (
            <tr><td colSpan={4} className="py-6 text-neutral-500">No assets yet.</td></tr>
          )}
        </tbody>
      </table>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl p-8 text-neutral-500">Loading library…</main>}>
      <Library />
    </Suspense>
  );
}
