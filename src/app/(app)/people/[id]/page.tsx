import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/assets";
import { requireUser } from "@/lib/session";
import { Badge, Card, Empty, formatDate, PageHeader, STATUS_TONE } from "@/components/ui";

export default async function PersonPage({ params }: PageProps<"/people/[id]">) {
  await requireUser();
  const { id } = await params;
  const person = await prisma.person.findUnique({
    where: { id },
    include: {
      assetRights: { include: { asset: true, rightsRecord: true } },
      consentEvents: { orderBy: { occurredAt: "desc" }, include: { rightsRecord: true, recordedBy: true } },
    },
  });
  if (!person) notFound();
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/people" className="text-neutral-500 hover:underline">People</Link></p>
      <PageHeader
        title={person.name}
        subtitle={[person.relationship.toLowerCase(), person.studentId && `student ID ${person.studentId}`, person.email].filter(Boolean).join(" · ")}
        actions={person.isMinor ? <Badge tone="warn">Under 18: guardian signature required</Badge> : undefined}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Appears in (${person.assetRights.length})`}>
          {person.assetRights.length === 0 ? <Empty>Not linked to any asset.</Empty> : (
            <ul className="space-y-2 text-sm">
              {person.assetRights.map((ar) => (
                <li key={ar.assetId} className="flex items-center justify-between gap-2">
                  <span>
                    <Link href={`/assets/${ar.assetId}`} className="hover:underline">{ar.asset.title}</Link>
                    <span className="block text-xs text-neutral-500">Release <Link href={`/rights/${ar.rightsRecordId}`} className="underline">expires {formatDate(ar.rightsRecord.expiryDate)}</Link></span>
                  </span>
                  <Badge tone={STATUS_TONE[ar.asset.status]}>{STATUS_LABEL[ar.asset.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Consent history">
          {person.consentEvents.length === 0 ? <p className="text-sm text-neutral-500">No consent events.</p> : (
            <ul className="space-y-2 text-sm">
              {person.consentEvents.map((e) => (
                <li key={e.id}>
                  <Badge tone={e.action === "WITHDRAWN" ? "bad" : e.action === "GRANTED" ? "good" : "neutral"}>{e.action.toLowerCase()}</Badge>{" "}
                  <Link href={`/rights/${e.rightsRecordId}`} className="underline">{e.rightsRecord.type.toLowerCase().replace(/_/g, " ")}</Link> · {formatDate(e.occurredAt)} · {e.recordedBy.name}
                  {e.note && <span className="block text-xs text-neutral-500">{e.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
