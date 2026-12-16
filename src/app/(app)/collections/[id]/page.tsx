import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/assets";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { Badge, Button, Card, Empty, formatDate, inputClass, PageHeader, STATUS_TONE } from "@/components/ui";
import { createShareLink, removeFromCollection, revokeShareLink } from "../actions";

export default async function CollectionPage({ params }: PageProps<"/collections/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const c = await prisma.collection.findUnique({
    where: { id },
    include: {
      owner: true,
      assets: { include: { asset: true }, orderBy: { addedAt: "desc" } },
      shares: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!c) notFound();
  const manage = c.ownerId === user.id || can(user.role, "rights.edit");
  const now = new Date();

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/collections" className="text-neutral-500 hover:underline">Collections</Link></p>
      <PageHeader title={c.name} subtitle={c.description ?? `Owned by ${c.owner.name}`} actions={<Link href={`/?collection=${c.id}`} className="text-sm underline">Open in library</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {c.assets.length === 0 ? <Empty>Add assets from their detail page.</Empty> : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {c.assets.map(({ asset }) => (
                <li key={asset.id} className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
                  <Link href={`/assets/${asset.id}`}>
                    <div className="flex aspect-[4/3] items-center justify-center bg-neutral-100 text-xs text-neutral-400">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {asset.currentVersionId ? <img src={`/api/assets/${asset.id}/thumbnail`} alt="" className="h-full w-full object-cover" /> : asset.type.toLowerCase()}
                    </div>
                  </Link>
                  <div className="space-y-1 p-3 text-sm">
                    <p className="line-clamp-1 font-medium">{asset.title}</p>
                    <div className="flex items-center justify-between">
                      <Badge tone={STATUS_TONE[asset.status]}>{STATUS_LABEL[asset.status]}</Badge>
                      {manage && <form action={removeFromCollection.bind(null, c.id, asset.id)}><button className="text-xs text-neutral-500 underline">Remove</button></form>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {manage && can(user.role, "asset.share") && (
          <Card title="Guest links">
            <p className="mb-3 text-xs text-neutral-500">For agencies or photographers. Guests only see assets that are approved with current rights.</p>
            <ul className="mb-4 space-y-2 text-sm">
              {c.shares.length === 0 && <li className="text-neutral-500">No links yet.</li>}
              {c.shares.map((s) => {
                const live = !s.revokedAt && s.expiresAt > now;
                return (
                  <li key={s.id} className="rounded-md border border-neutral-200 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.label ?? "Guest link"}</span>
                      <Badge tone={live ? "good" : "neutral"}>{live ? `until ${formatDate(s.expiresAt)}` : s.revokedAt ? "revoked" : "expired"}</Badge>
                    </div>
                    {live && (
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="truncate text-xs text-neutral-500">/share/{s.token}</code>
                        <form action={revokeShareLink.bind(null, c.id, s.id)}><button className="text-xs underline">Revoke</button></form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <form action={createShareLink.bind(null, c.id)} className="space-y-2">
              <input name="label" placeholder="Who is it for?" className={inputClass} />
              <select name="days" className={inputClass} defaultValue="14" aria-label="Expires after">
                {[3, 7, 14, 30, 90].map((d) => <option key={d} value={d}>Expires after {d} days</option>)}
              </select>
              <Button variant="secondary">Create guest link</Button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
