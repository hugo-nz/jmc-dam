import Link from "next/link";
import { notFound } from "next/navigation";
import { CHANNEL_LABEL, CHANNELS, shareStatusByChannel, STATUS_LABEL } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { describeReason } from "@/lib/rights";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { Badge, Button, Card, Empty, Field, formatBytes, formatDate, inputClass, PageHeader, STATUS_TONE } from "@/components/ui";
import {
  addTag, addToCollection, attachRights, changeStatus, detachRights, markUsageRemoved,
  pushToPlatform, recordUsage, removeTag, updateDetails,
} from "./actions";
import { NewVersion } from "./new-version";

const LOCATION_LABEL: Record<string, string> = {
  WEB_PAGE: "Web page", LANDING_PAGE: "Landing page", BLOG_POST: "Blog post", MARKETING_EMAIL: "Marketing email",
  META_AD: "Meta ad", SOCIAL_POST: "Social post", OFFLINE: "Offline / print",
};
const METHOD_LABEL: Record<string, string> = {
  HUBSPOT_SCAN: "HubSpot scan", WEBSITE_CRAWL: "Website crawl", META_SCAN: "Meta scan", CDN_LOG: "Delivery link", MANUAL: "Recorded manually",
};

export default async function AssetPage({ params }: PageProps<"/assets/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      owner: true,
      currentVersion: { include: { renditions: true } },
      versions: { orderBy: { versionNumber: "desc" }, include: { uploadedBy: true } },
      tags: { include: { tag: true } },
      metadata: true,
      collections: { include: { collection: true } },
      rights: { include: { rightsRecord: true, person: true } },
      approvals: { orderBy: { createdAt: "desc" }, include: { reviewer: true } },
      distributions: { orderBy: { createdAt: "desc" } },
      usages: { orderBy: [{ removedAt: { sort: "asc", nulls: "first" } }, { lastSeenAt: "desc" }] },
    },
  });
  if (!asset) notFound();

  const [fields, allRights, people, collections, auditEntries] = await Promise.all([
    prisma.metadataField.findMany({ orderBy: { name: "asc" } }),
    can(user.role, "rights.edit") ? prisma.rightsRecord.findMany({ orderBy: { createdAt: "desc" }, take: 200 }) : [],
    can(user.role, "rights.edit") ? prisma.person.findMany({ orderBy: { name: "asc" } }) : [],
    prisma.collection.findMany({ orderBy: { name: "asc" } }),
    prisma.auditLog.findMany({ where: { entity: "Asset", entityId: id }, orderBy: { createdAt: "desc" }, take: 15, include: { user: true } }),
  ]);

  const share = shareStatusByChannel(asset.status, asset.rights);
  const holders = Object.fromEntries(asset.rights.map((r) => [r.rightsRecordId, r.person?.name ?? r.rightsRecord.holder]));
  const isOwner = asset.ownerId === user.id;
  const canEdit = isOwner ? can(user.role, "asset.upload") : can(user.role, "rights.edit");
  const canApprove = can(user.role, "asset.approve");
  const canShare = can(user.role, "asset.share");
  const metaValue = (fieldId: string) => asset.metadata.find((m) => m.fieldId === fieldId)?.value ?? "";
  const hasWeb = asset.currentVersion?.renditions.some((r) => r.preset === "web");
  const activeUsages = asset.usages.filter((u) => !u.removedAt);

  const statusButton = (action: string, label: string, variant: "primary" | "secondary" | "danger" = "secondary") => (
    <form action={changeStatus.bind(null, asset.id, action)}>
      <Button variant={variant}>{label}</Button>
    </form>
  );

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/" className="text-neutral-500 hover:underline">Library</Link></p>
      <PageHeader
        title={asset.title}
        subtitle={<>Owner {asset.owner.name} · {asset.type.toLowerCase()} · updated {formatDate(asset.updatedAt)}</>}
        actions={
          <>
            <Badge tone={STATUS_TONE[asset.status]}>{STATUS_LABEL[asset.status]}</Badge>
            {asset.status === "DRAFT" && canEdit && statusButton("submit", "Submit for review", "primary")}
            {canApprove && ["DRAFT", "IN_REVIEW", "RESTRICTED"].includes(asset.status) && statusButton("approve", "Approve", "primary")}
            {canApprove && asset.status === "IN_REVIEW" && statusButton("reject", "Request changes")}
            {canApprove && asset.status === "APPROVED" && statusButton("restrict", "Restrict")}
            {canApprove && asset.status !== "ARCHIVED" && statusButton("archive", "Archive")}
            {canApprove && ["ARCHIVED", "EXPIRED"].includes(asset.status) && statusButton("restore", "Move to draft")}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex aspect-video items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-sm text-neutral-400">
              {hasWeb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/assets/${asset.id}/thumbnail?preset=web`} alt={asset.title} className="max-h-full max-w-full object-contain" />
              ) : asset.currentVersion ? (
                `${asset.currentVersion.originalName} (no preview yet)`
              ) : (
                "No file uploaded"
              )}
            </div>
          </Card>

          <Card title="Where it can be used">
            <ul className="divide-y divide-neutral-100">
              {CHANNELS.map((c) => {
                const r = share[c];
                return (
                  <li key={c} className="flex flex-wrap items-start justify-between gap-3 py-2 text-sm">
                    <div>
                      <span className="font-medium">{CHANNEL_LABEL[c]}</span>
                      {!r.allowed && (
                        <ul className="mt-1 list-disc pl-5 text-xs text-neutral-500">
                          {r.reasons.map((reason, i) => <li key={i}>{describeReason(reason, holders)}</li>)}
                        </ul>
                      )}
                    </div>
                    {r.allowed ? (
                      <span className="flex items-center gap-2">
                        <Badge tone="good">Allowed</Badge>
                        <a className="text-xs underline" href={`/api/assets/${asset.id}/download?channel=${c}`}>Original</a>
                        {hasWeb && <a className="text-xs underline" href={`/api/assets/${asset.id}/download?channel=${c}&preset=web`}>Web size</a>}
                      </span>
                    ) : (
                      <Badge tone="bad">Blocked</Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title={`Where it's used (${activeUsages.length})`}>
            {asset.usages.length === 0 ? (
              <Empty>Not found on any page, email or ad yet. Scans run nightly.</Empty>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr><th className="pb-2 pr-3">Location</th><th className="pr-3">Type</th><th className="pr-3">Found by</th><th className="pr-3">Last seen</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {asset.usages.map((u) => (
                    <tr key={u.id} className={u.removedAt ? "text-neutral-400" : ""}>
                      <td className="py-2 pr-3">
                        {u.locationRef.startsWith("http") ? <a href={u.locationRef} className="underline" target="_blank" rel="noreferrer">{u.title ?? u.locationRef}</a> : (u.title ?? u.locationRef)}
                        {u.removedAt && " (removed)"}
                      </td>
                      <td className="pr-3">{LOCATION_LABEL[u.locationType]}</td>
                      <td className="pr-3">{METHOD_LABEL[u.method]}</td>
                      <td className="pr-3">{formatDate(u.lastSeenAt)}</td>
                      <td className="text-right">
                        {!u.removedAt && can(user.role, "usage.record") && (
                          <form action={markUsageRemoved.bind(null, u.id)}><button className="text-xs text-neutral-500 underline">Mark removed</button></form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {can(user.role, "usage.record") && (
              <form action={recordUsage.bind(null, asset.id)} className="mt-4 grid gap-2 border-t border-neutral-100 pt-4 sm:grid-cols-4">
                <select name="locationType" className={inputClass} aria-label="Location type" defaultValue="OFFLINE">
                  {Object.entries(LOCATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input name="locationRef" required placeholder="URL or description" className={`${inputClass} sm:col-span-2`} />
                <Button variant="secondary">Record a use</Button>
              </form>
            )}
          </Card>

          <Card title="Platform copies">
            {asset.distributions.length === 0 ? (
              <p className="text-sm text-neutral-500">Not shared to HubSpot or Meta yet. Approved assets sync to HubSpot automatically.</p>
            ) : (
              <ul className="divide-y divide-neutral-100 text-sm">
                {asset.distributions.map((d) => (
                  <li key={d.id} className="flex items-center justify-between py-2">
                    <span>
                      <span className="font-medium">{d.platform === "HUBSPOT" ? "HubSpot Files" : "Meta ad library"}</span>
                      {d.externalUrl && <> · <a href={d.externalUrl} className="underline" target="_blank" rel="noreferrer">open</a></>}
                      {d.error && <span className="block text-xs text-red-600">{d.error}</span>}
                    </span>
                    <Badge tone={d.status === "LIVE" ? "good" : d.status === "FAILED" ? "bad" : "neutral"}>{d.status.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
            )}
            {canShare && (
              <div className="mt-4 flex gap-2">
                <form action={pushToPlatform.bind(null, asset.id, "HUBSPOT")}>
                  <Button variant="secondary" disabled={!share.WEBSITE.allowed && !share.EMAIL.allowed}>Sync to HubSpot now</Button>
                </form>
                <form action={pushToPlatform.bind(null, asset.id, "META")}>
                  <Button variant="secondary" disabled={!share.SOCIAL_PAID.allowed}>Send to Meta ad library</Button>
                </form>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Details">
            <form action={updateDetails.bind(null, asset.id)} className="space-y-3">
              <fieldset disabled={!canEdit} className="space-y-3">
                <Field label="Title"><input name="title" defaultValue={asset.title} required className={inputClass} /></Field>
                <Field label="Description"><textarea name="description" defaultValue={asset.description ?? ""} rows={3} className={inputClass} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Campus"><input name="campus" defaultValue={asset.campus ?? ""} className={inputClass} /></Field>
                  <Field label="Course"><input name="course" defaultValue={asset.course ?? ""} className={inputClass} /></Field>
                </div>
                {fields.map((f) => (
                  <Field key={f.id} label={f.name + (f.required ? " *" : "")}>
                    {f.type === "LIST" ? (
                      <select name={`meta:${f.id}`} defaultValue={metaValue(f.id)} className={inputClass}>
                        <option value="" />
                        {f.options.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input name={`meta:${f.id}`} type={f.type === "DATE" ? "date" : f.type === "NUMBER" ? "number" : "text"} defaultValue={metaValue(f.id)} required={f.required} className={inputClass} />
                    )}
                  </Field>
                ))}
                {canEdit && <Button>Save details</Button>}
              </fieldset>
            </form>
          </Card>

          <Card title="Tags">
            <div className="flex flex-wrap gap-2">
              {asset.tags.length === 0 && <span className="text-sm text-neutral-500">No tags yet.</span>}
              {asset.tags.map(({ tag }) => (
                <form key={tag.id} action={removeTag.bind(null, asset.id, tag.id)}>
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
                    <span className="text-neutral-400">{tag.vocabulary}:</span>{tag.name}
                    {canEdit && <button aria-label={`Remove ${tag.name}`} className="text-neutral-400 hover:text-neutral-900">×</button>}
                  </span>
                </form>
              ))}
            </div>
            {canEdit && (
              <form action={addTag.bind(null, asset.id)} className="mt-3 flex gap-2">
                <select name="vocabulary" className={`${inputClass} w-32`} aria-label="Vocabulary">
                  {["general", "subject", "campus", "course", "campaign", "people"].map((v) => <option key={v}>{v}</option>)}
                </select>
                <input name="name" placeholder="Add a tag" className={inputClass} />
                <Button variant="secondary">Add</Button>
              </form>
            )}
          </Card>

          <Card title="Rights and releases" actions={can(user.role, "rights.edit") ? <Link href={`/rights/new?asset=${asset.id}`} className="text-xs underline">New record</Link> : undefined}>
            {asset.rights.length === 0 ? (
              <p className="text-sm text-amber-700">No release, licence or consent attached. This asset can&apos;t be shared until one is.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {asset.rights.map(({ rightsRecord: r, person }) => (
                  <li key={r.id} className="rounded-md border border-neutral-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/rights/${r.id}`} className="font-medium hover:underline">{person?.name ?? r.holder}</Link>
                      {can(user.role, "rights.edit") && (
                        <form action={detachRights.bind(null, asset.id, r.id)}><button className="text-xs text-neutral-500 underline">Detach</button></form>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500">{r.type.toLowerCase().replace(/_/g, " ")} · expires {formatDate(r.expiryDate)}{r.withdrawnAt && " · consent withdrawn"}</p>
                    <p className="mt-1 text-xs">{r.permittedChannels.map((c) => CHANNEL_LABEL[c]).join(", ")}</p>
                  </li>
                ))}
              </ul>
            )}
            {can(user.role, "rights.edit") && allRights.length > 0 && (
              <form action={attachRights.bind(null, asset.id)} className="mt-3 space-y-2">
                <select name="rightsRecordId" className={inputClass} aria-label="Rights record" defaultValue="">
                  <option value="" disabled>Attach an existing record…</option>
                  {allRights.map((r) => <option key={r.id} value={r.id}>{r.holder} · {r.type.toLowerCase().replace(/_/g, " ")} · {formatDate(r.expiryDate)}</option>)}
                </select>
                <select name="personId" className={inputClass} aria-label="Person pictured" defaultValue="">
                  <option value="">Person pictured (for model releases)</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isMinor ? " (under 18)" : ""}</option>)}
                </select>
                <Button variant="secondary">Attach</Button>
              </form>
            )}
          </Card>

          <Card title="Collections">
            <ul className="mb-3 space-y-1 text-sm">
              {asset.collections.length === 0 && <li className="text-neutral-500">Not in any collection.</li>}
              {asset.collections.map(({ collection }) => <li key={collection.id}><Link href={`/collections/${collection.id}`} className="underline">{collection.name}</Link></li>)}
            </ul>
            {collections.length > 0 && (
              <form action={addToCollection.bind(null, asset.id)} className="flex gap-2">
                <select name="collectionId" className={inputClass} aria-label="Collection" defaultValue="">
                  <option value="" disabled>Add to collection…</option>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <Button variant="secondary">Add</Button>
              </form>
            )}
          </Card>

          <Card title="Versions">
            <ul className="space-y-2 text-sm">
              {asset.versions.map((v) => (
                <li key={v.id} className="flex justify-between gap-2">
                  <span>v{v.versionNumber} · {v.originalName}{v.id === asset.currentVersionId && <Badge tone="info">current</Badge>}</span>
                  <span className="whitespace-nowrap text-xs text-neutral-500">{formatBytes(Number(v.sizeBytes))} · {formatDate(v.createdAt)}</span>
                </li>
              ))}
            </ul>
            {canEdit && <NewVersion assetId={asset.id} />}
          </Card>

          <Card title="History">
            <ul className="space-y-2 text-xs text-neutral-600">
              {asset.approvals.map((a) => (
                <li key={a.id}><span className="font-medium">{a.reviewer.name}</span> {a.decision.toLowerCase().replace("_", " ")}{a.comment && `: “${a.comment}”`} · {formatDate(a.createdAt)}</li>
              ))}
              {auditEntries.map((e) => (
                <li key={e.id}>{e.user?.name ?? "System"} · {e.action.replace("asset.", "").replace(/[._]/g, " ")} · {formatDate(e.createdAt)}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
