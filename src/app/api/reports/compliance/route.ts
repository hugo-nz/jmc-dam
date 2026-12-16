import { getSession } from "@/lib/auth";
import { complianceReport, toCsv } from "@/lib/reports";

/** CSV export of the compliance report: one row per issue. */
export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Unauthorised", { status: 401 });
  const r = await complianceReport();
  const rows = [
    ...r.takenDownStillUsed.map((u) => ({ issue: "Expired asset still in use", asset: u.asset.title, detail: u.title ?? u.locationRef, location: u.locationRef, date: u.lastSeenAt })),
    ...r.expiring.flatMap((x) => x.assets.map(({ asset }) => ({ issue: "Rights expiring within 90 days", asset: asset.title, detail: x.holder, location: "", date: x.expiryDate }))),
    ...r.noRights.map((a) => ({ issue: "No rights record", asset: a.title, detail: `Owner ${a.owner.name}`, location: "", date: a.createdAt })),
    ...r.failedSyncs.map((d) => ({ issue: `${d.platform} sync failed`, asset: d.asset.title, detail: d.error ?? "", location: "", date: d.createdAt })),
  ];
  return new Response(toCsv(rows) || "issue,asset,detail,location,date\n", {
    headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="dam-compliance-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
