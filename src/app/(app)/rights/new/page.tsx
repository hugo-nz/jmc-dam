import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Card, Field, inputClass, PageHeader } from "@/components/ui";
import { createRights } from "../actions";
import { RightsFields } from "../rights-form";

export default async function NewRights({ searchParams }: PageProps<"/rights/new">) {
  await requireUser("rights.edit");
  const sp = await searchParams;
  const assetId = typeof sp.asset === "string" ? sp.asset : "";
  const [asset, people] = await Promise.all([
    assetId ? prisma.asset.findUnique({ where: { id: assetId } }) : null,
    prisma.person.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="New rights record" subtitle={asset ? `Will be attached to “${asset.title}”` : undefined} />
      <Card className="max-w-3xl">
        <form action={createRights}>
          <input type="hidden" name="assetId" value={asset?.id ?? ""} />
          <RightsFields submitLabel="Save rights record">
            <Field label="Person pictured" hint="For model releases. Records a consent event for this person.">
              <select name="personId" className={inputClass} defaultValue="">
                <option value="">None</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isMinor ? " (under 18)" : ""}</option>)}
              </select>
            </Field>
          </RightsFields>
        </form>
      </Card>
    </>
  );
}
