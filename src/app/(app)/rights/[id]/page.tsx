import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/assets";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { Badge, Button, Card, Empty, formatDate, inputClass, PageHeader, STATUS_TONE } from "@/components/ui";
import { updateRights, withdrawConsent } from "../actions";
import { RightsFields } from "../rights-form";

export default async function RightsDetail({ params }: PageProps<"/rights/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const record = await prisma.rightsRecord.findUnique({
    where: { id },
    include: {
      assets: { include: { asset: true, person: true } },
      consentEvents: { orderBy: { occurredAt: "desc" }, include: { person: true, recordedBy: true } },
    },
  });
  if (!record) notFound();
  const editable = can(user.role, "rights.edit");

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/rights" className="text-neutral-500 hover:underline">Rights</Link></p>
      <PageHeader
        title={record.holder}
        subtitle={`${record.type.toLowerCase().replace(/_/g, " ")} · ${formatDate(record.startDate)} to ${formatDate(record.expiryDate)}`}
        actions={
          <>
            {record.withdrawnAt && <Badge tone="bad">Consent withdrawn {formatDate(record.withdrawnAt)}</Badge>}
            {record.documentS3Key && <a className="text-sm underline" href={`/api/rights/${record.id}/document`}>Signed document</a>}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-2">
          <form action={updateRights.bind(null, record.id)}>
            <fieldset disabled={!editable}>
              <RightsFields record={record} submitLabel="Save changes" />
            </fieldset>
          </form>
        </Card>
        <div className="space-y-6">
          <Card title={`Assets covered (${record.assets.length})`}>
            {record.assets.length === 0 ? <Empty>Not attached to any asset.</Empty> : (
              <ul className="space-y-2 text-sm">
                {record.assets.map(({ asset, person }) => (
                  <li key={asset.id} className="flex items-center justify-between gap-2">
                    <Link href={`/assets/${asset.id}`} className="hover:underline">{asset.title}{person && <span className="text-neutral-500"> · {person.name}</span>}</Link>
                    <Badge tone={STATUS_TONE[asset.status]}>{STATUS_LABEL[asset.status]}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Consent history">
            {record.consentEvents.length === 0 ? <p className="text-sm text-neutral-500">No consent events recorded.</p> : (
              <ul className="space-y-2 text-xs text-neutral-600">
                {record.consentEvents.map((e) => (
                  <li key={e.id}><span className="font-medium">{e.person.name}</span> {e.action.toLowerCase()} · {formatDate(e.occurredAt)} · recorded by {e.recordedBy.name}{e.note && `: ${e.note}`}</li>
                ))}
              </ul>
            )}
          </Card>
          {editable && !record.withdrawnAt && (
            <Card title="Withdraw consent">
              <p className="mb-3 text-sm text-neutral-600">
                All {record.assets.length} linked assets will be expired immediately and permanently removed from HubSpot and Meta.
              </p>
              <form action={withdrawConsent.bind(null, record.id)} className="space-y-2">
                <textarea name="note" rows={2} placeholder="How was the withdrawal received? (email, phone, form)" className={inputClass} />
                <Button variant="danger">Withdraw consent</Button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
