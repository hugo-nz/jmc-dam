import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Button, Card, Empty, Field, inputClass, PageHeader } from "@/components/ui";
import { createCollection } from "./actions";

export default async function CollectionsPage() {
  await requireUser();
  const collections = await prisma.collection.findMany({
    orderBy: { createdAt: "desc" },
    include: { owner: true, _count: { select: { assets: true } } },
  });
  return (
    <>
      <PageHeader title="Collections" subtitle="Curated sets of assets, such as a campaign kit or open day pack" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {collections.length === 0 ? <Empty>No collections yet.</Empty> : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {collections.map((c) => (
                <li key={c.id} className="rounded-lg border border-neutral-200 bg-white p-4">
                  <Link href={`/collections/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                  {c.description && <p className="mt-1 line-clamp-2 text-sm text-neutral-600">{c.description}</p>}
                  <p className="mt-2 text-xs text-neutral-500">{c._count.assets} assets · {c.owner.name}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Card title="New collection">
          <form action={createCollection} className="space-y-3">
            <Field label="Name"><input name="name" required className={inputClass} /></Field>
            <Field label="Description"><textarea name="description" rows={3} className={inputClass} /></Field>
            <Button>Create collection</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
