import Link from "next/link";
import { STATUS_LABEL } from "@/lib/assets";
import { complianceReport } from "@/lib/reports";
import { requireUser } from "@/lib/session";
import { Card, daysUntil, Empty, formatDate, PageHeader } from "@/components/ui";

const LOCATION_LABEL: Record<string, string> = {
  WEB_PAGE: "Web pages", LANDING_PAGE: "Landing pages", BLOG_POST: "Blog posts", MARKETING_EMAIL: "Marketing emails",
  META_AD: "Meta ads", SOCIAL_POST: "Social posts", OFFLINE: "Offline / print",
};

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" | "warn" }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone === "bad" && value ? "text-red-600" : tone === "warn" && value ? "text-amber-600" : ""}`}>{value}</p>
    </div>
  );
}

export default async function ReportsPage() {
  await requireUser();
  const r = await complianceReport();
  const expiringAssets = r.expiring.reduce((n, x) => n + x.assets.length, 0);
  const totalUsages = r.usageCounts.reduce((n, x) => n + x._count, 0);

  return (
    <>
      <PageHeader
        title="Compliance and usage"
        subtitle="Live view; rights managers also get expiry warnings by email at 60, 30 and 7 days"
        actions={<a href="/api/reports/compliance" className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-50">Download CSV</a>}
      />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Expired assets still in use" value={r.takenDownStillUsed.length} tone="bad" />
        <Stat label="Assets with rights expiring in 90 days" value={expiringAssets} tone="warn" />
        <Stat label="Assets with no rights record" value={r.noRights.length} tone="warn" />
        <Stat label="Failed platform syncs" value={r.failedSyncs.length} tone="bad" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Expired assets still in use" className="lg:col-span-2">
          {r.takenDownStillUsed.length === 0 ? <Empty>Nothing to fix.</Empty> : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-neutral-500"><tr><th className="pb-2 pr-3">Asset</th><th className="pr-3">Where</th><th>Last seen</th></tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {r.takenDownStillUsed.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-3"><Link href={`/assets/${u.assetId}`} className="underline">{u.asset.title}</Link></td>
                    <td className="pr-3">{u.locationRef.startsWith("http") ? <a href={u.locationRef} className="underline" target="_blank" rel="noreferrer">{u.title ?? u.locationRef}</a> : (u.title ?? u.locationRef)}</td>
                    <td>{formatDate(u.lastSeenAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Rights expiring in the next 90 days">
          {r.expiring.length === 0 ? <Empty>None.</Empty> : (
            <ul className="divide-y divide-neutral-100 text-sm">
              {r.expiring.map((x) => (
                <li key={x.id} className="py-2">
                  <div className="flex justify-between gap-2">
                    <Link href={`/rights/${x.id}`} className="font-medium hover:underline">{x.holder}</Link>
                    <span className="text-amber-700">{daysUntil(x.expiryDate!)} days · {formatDate(x.expiryDate)}</span>
                  </div>
                  <ul className="mt-1 text-xs text-neutral-500">
                    {x.assets.map(({ asset }) => <li key={asset.id}><Link href={`/assets/${asset.id}`} className="underline">{asset.title}</Link> · used in {asset._count.usages} places</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Assets with no rights record">
          {r.noRights.length === 0 ? <Empty>Every asset has rights attached.</Empty> : (
            <ul className="divide-y divide-neutral-100 text-sm">
              {r.noRights.slice(0, 50).map((a) => (
                <li key={a.id} className="flex justify-between gap-2 py-2">
                  <Link href={`/assets/${a.id}`} className="hover:underline">{a.title}</Link>
                  <span className="text-xs text-neutral-500">{STATUS_LABEL[a.status]} · {a.owner.name}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Library by status">
          <ul className="space-y-1 text-sm">
            {r.statusCounts.map((s) => <li key={s.status} className="flex justify-between"><span>{STATUS_LABEL[s.status]}</span><span className="font-medium">{s._count}</span></li>)}
          </ul>
        </Card>

        <Card title={`Active usage (${totalUsages})`}>
          <ul className="space-y-1 text-sm">
            {r.usageCounts.length === 0 && <li className="text-neutral-500">No usage recorded yet.</li>}
            {r.usageCounts.map((u) => <li key={u.locationType} className="flex justify-between"><span>{LOCATION_LABEL[u.locationType]}</span><span className="font-medium">{u._count}</span></li>)}
          </ul>
        </Card>

        {r.failedSyncs.length > 0 && (
          <Card title="Failed platform syncs" className="lg:col-span-2">
            <ul className="divide-y divide-neutral-100 text-sm">
              {r.failedSyncs.map((d) => (
                <li key={d.id} className="py-2"><Link href={`/assets/${d.assetId}`} className="underline">{d.asset.title}</Link> · {d.platform} · <span className="text-red-600">{d.error}</span></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
