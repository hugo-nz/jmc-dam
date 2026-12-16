import Link from "next/link";
import { prisma } from "@/lib/db";
import { CHANNEL_LABEL } from "@/lib/assets";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { Badge, daysUntil, Empty, formatDate, LinkButton, PageHeader, type Tone } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";

const VIEWS = { all: "All", current: "Current", expiring: "Expiring in 60 days", expired: "Expired", withdrawn: "Consent withdrawn" } as const;

export default async function RightsPage({ searchParams }: PageProps<"/rights">) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = (Object.keys(VIEWS).find((k) => k === sp.view) ?? "all") as keyof typeof VIEWS;
  const now = new Date();
  const in60 = new Date(now.getTime() + 60 * 86400000);
  const where: Prisma.RightsRecordWhereInput =
    view === "current" ? { withdrawnAt: null, OR: [{ expiryDate: null }, { expiryDate: { gt: now } }] }
    : view === "expiring" ? { withdrawnAt: null, expiryDate: { gt: now, lte: in60 } }
    : view === "expired" ? { withdrawnAt: null, expiryDate: { lte: now } }
    : view === "withdrawn" ? { withdrawnAt: { not: null } }
    : {};
  const records = await prisma.rightsRecord.findMany({
    where,
    orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }],
    include: { _count: { select: { assets: true } } },
    take: 500,
  });

  const state = (r: (typeof records)[number]): [string, Tone] => {
    if (r.withdrawnAt) return ["Withdrawn", "bad"];
    if (r.expiryDate && r.expiryDate <= now) return ["Expired", "bad"];
    if (r.expiryDate && r.expiryDate <= in60) return [`${daysUntil(r.expiryDate, now)} days left`, "warn"];
    return ["Current", "good"];
  };

  return (
    <>
      <PageHeader
        title="Rights and releases"
        subtitle="Model and location releases, licences and consent forms"
        actions={can(user.role, "rights.edit") ? <LinkButton href="/rights/new">New rights record</LinkButton> : undefined}
      />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">
        {Object.entries(VIEWS).map(([k, l]) => (
          <Link key={k} href={`/rights?view=${k}`} className={`rounded-full px-3 py-1 ${k === view ? "bg-neutral-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{l}</Link>
        ))}
      </nav>
      {records.length === 0 ? (
        <Empty>No rights records in this view.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 text-xs text-neutral-500">
              <tr><th className="px-4 py-2">Granted by</th><th className="px-4">Type</th><th className="px-4">Channels</th><th className="px-4">Expires</th><th className="px-4">Assets</th><th className="px-4">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {records.map((r) => {
                const [label, tone] = state(r);
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2"><Link href={`/rights/${r.id}`} className="font-medium hover:underline">{r.holder}</Link></td>
                    <td className="px-4">{r.type.toLowerCase().replace(/_/g, " ")}</td>
                    <td className="px-4 text-xs">{r.permittedChannels.map((c) => CHANNEL_LABEL[c]).join(", ")}</td>
                    <td className="px-4">{formatDate(r.expiryDate)}</td>
                    <td className="px-4">{r._count.assets}</td>
                    <td className="px-4"><Badge tone={tone}>{label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
