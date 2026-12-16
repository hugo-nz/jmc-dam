import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import { Badge, Button, Card, Empty, Field, inputClass, PageHeader } from "@/components/ui";
import { createPerson } from "../rights/actions";

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const user = await requireUser();
  const q = typeof (await searchParams).q === "string" ? ((await searchParams).q as string) : "";
  const people = await prisma.person.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { studentId: { contains: q } }] } : {},
    orderBy: { name: "asc" },
    include: { _count: { select: { assetRights: true } }, consentEvents: { orderBy: { occurredAt: "desc" }, take: 1 } },
    take: 500,
  });
  return (
    <>
      <PageHeader title="People" subtitle="Students, staff and talent who appear in assets" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Search by name or student ID" className={inputClass} /><Button variant="secondary">Search</Button></form>
          {people.length === 0 ? <Empty>No people found.</Empty> : (
            <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 bg-white">
              {people.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <Link href={`/people/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                  <span className="flex items-center gap-2">
                    {p.isMinor && <Badge tone="warn">Under 18</Badge>}
                    {p.consentEvents[0]?.action === "WITHDRAWN" && <Badge tone="bad">Consent withdrawn</Badge>}
                    <Badge>{p.relationship.toLowerCase()}</Badge>
                    <span className="text-xs text-neutral-500">{p._count.assetRights} assets</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {can(user.role, "rights.edit") && (
          <Card title="Add a person">
            <form action={createPerson} className="space-y-3">
              <Field label="Full name"><input name="name" required className={inputClass} /></Field>
              <Field label="Relationship">
                <select name="relationship" className={inputClass}>
                  <option value="STUDENT">Student</option><option value="STAFF">Staff</option><option value="TALENT">Talent</option><option value="PUBLIC">Member of the public</option>
                </select>
              </Field>
              <Field label="Student ID"><input name="studentId" className={inputClass} /></Field>
              <Field label="Email"><input name="email" type="email" className={inputClass} /></Field>
              <Field label="Phone"><input name="phone" className={inputClass} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isMinor" /> Under 18</label>
              <Button>Add person</Button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
