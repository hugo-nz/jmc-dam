import Link from "next/link";
import { prisma } from "@/lib/db";
import { searchAssets, STATUS_LABEL, type LibraryFilters } from "@/lib/assets";
import { effectiveExpiry } from "@/lib/rights";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { Badge, daysUntil, Empty, formatDate, inputClass, LinkButton, PageHeader, STATUS_TONE } from "@/components/ui";
import type { AssetStatus, AssetType } from "@/generated/prisma/enums";

const STATUSES: AssetStatus[] = ["DRAFT", "IN_REVIEW", "APPROVED", "RESTRICTED", "EXPIRED", "ARCHIVED"];
const TYPES: AssetType[] = ["IMAGE", "VIDEO", "AUDIO", "DOCUMENT", "OTHER"];

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function Library({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;
  const filters: LibraryFilters = {
    q: one(sp.q) || undefined,
    status: STATUSES.find((s) => s === one(sp.status)),
    type: TYPES.find((t) => t === one(sp.type)),
    tag: one(sp.tag) || undefined,
    collection: one(sp.collection) || undefined,
    expiring: one(sp.expiring) === "1",
    page: Number(one(sp.page) ?? 1) || 1,
  };
  const [{ items, total, page, pages }, tags, collections] = await Promise.all([
    searchAssets(filters),
    prisma.tag.findMany({ orderBy: [{ vocabulary: "asc" }, { name: "asc" }] }),
    prisma.collection.findMany({ orderBy: { name: "asc" } }),
  ]);

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, one(v)])), ...patch })) {
      if (v) p.set(k, v);
    }
    return `/?${p}`;
  };

  return (
    <>
      <PageHeader
        title="Asset library"
        subtitle={`${total} asset${total === 1 ? "" : "s"}`}
        actions={can(user.role, "asset.upload") ? <LinkButton href="/upload">Upload assets</LinkButton> : undefined}
      />

      <form className="mb-6 grid grid-cols-2 gap-3 rounded-lg border border-neutral-200 bg-white p-4 md:grid-cols-6" action="/">
        <input name="q" defaultValue={filters.q} placeholder="Search titles, tags, campus, metadata" className={`${inputClass} col-span-2`} />
        <select name="status" defaultValue={filters.status ?? ""} className={inputClass} aria-label="Status">
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select name="type" defaultValue={filters.type ?? ""} className={inputClass} aria-label="Type">
          <option value="">Any type</option>
          {TYPES.map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}
        </select>
        <select name="tag" defaultValue={filters.tag ?? ""} className={inputClass} aria-label="Tag">
          <option value="">Any tag</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.vocabulary}: {t.name}</option>)}
        </select>
        <select name="collection" defaultValue={filters.collection ?? ""} className={inputClass} aria-label="Collection">
          <option value="">Any collection</option>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-700 md:col-span-4">
          <input type="checkbox" name="expiring" value="1" defaultChecked={filters.expiring} /> Rights expiring in the next 60 days
        </label>
        <div className="col-span-2 flex justify-end gap-2">
          <LinkButton href="/" variant="ghost">Clear</LinkButton>
          <button className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white">Search</button>
        </div>
      </form>

      {items.length === 0 ? (
        <Empty>No assets match these filters.</Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((a) => {
            const expiry = effectiveExpiry(a.rights.map((r) => ({ ...r.rightsRecord, coversMinor: false })));
            const days = expiry ? daysUntil(expiry) : null;
            return (
              <li key={a.id} className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
                <Link href={`/assets/${a.id}`} className="block">
                  <div className="flex aspect-[4/3] items-center justify-center bg-neutral-100 text-xs uppercase tracking-wide text-neutral-400">
                    {a.currentVersionId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/assets/${a.id}/thumbnail`} alt="" className="h-full w-full object-cover" />
                    ) : (
                      a.type.toLowerCase()
                    )}
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="line-clamp-2 text-sm font-medium">{a.title}</p>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                      {a.rights.length === 0 && <Badge tone="warn">No rights</Badge>}
                      {days !== null && days > 0 && days <= 60 && <Badge tone="warn">Expires in {days}d</Badge>}
                    </div>
                    <p className="text-xs text-neutral-500">
                      {a._count.usages} place{a._count.usages === 1 ? "" : "s"} used · rights {formatDate(expiry)}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link href={qs({ page: String(page - 1) })} className="underline">Previous</Link>}
          <span className="text-neutral-500">Page {page} of {pages}</span>
          {page < pages && <Link href={qs({ page: String(page + 1) })} className="underline">Next</Link>}
        </nav>
      )}
    </>
  );
}
