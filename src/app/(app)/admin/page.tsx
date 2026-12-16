import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Badge, Button, Card, Field, formatDate, inputClass, PageHeader } from "@/components/ui";
import { createField, deleteField, runJob, setUserRole } from "./actions";

const ROLE_LABEL = { ADMIN: "Administrator", RIGHTS_MANAGER: "Rights manager", PUBLISHER: "Publisher", CONTRIBUTOR: "Contributor", VIEWER: "Viewer" } as const;

export default async function AdminPage() {
  const me = await requireUser("admin.settings");
  const [users, fields, recent] = await Promise.all([
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    prisma.metadataField.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { values: true } } } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { user: true } }),
  ]);
  const integrations = [
    { name: "Microsoft Entra ID", on: Boolean(process.env.ENTRA_CLIENT_ID), note: process.env.ENTRA_GROUP_ADMIN ? "Roles follow Entra groups at each sign-in" : "Roles are managed here" },
    { name: "HubSpot", on: Boolean(process.env.HUBSPOT_ACCESS_TOKEN), note: `Approved assets sync to ${process.env.HUBSPOT_FOLDER_PATH ?? "/DAM"}` },
    { name: "Meta ad account", on: Boolean(process.env.META_SYSTEM_USER_TOKEN && process.env.META_AD_ACCOUNT_ID), note: process.env.META_AD_ACCOUNT_ID ?? "Not configured" },
    { name: "Website crawl", on: Boolean(process.env.WEBSITE_SITEMAP_URL), note: process.env.WEBSITE_SITEMAP_URL ?? "Set WEBSITE_SITEMAP_URL" },
    { name: "Email (Amazon SES)", on: Boolean(process.env.EMAIL_FROM) && process.env.EMAIL_DRIVER !== "log", note: process.env.EMAIL_FROM ?? "Emails are logged only" },
  ];

  return (
    <>
      <PageHeader title="Administration" subtitle="Users, metadata fields and integrations" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={`Users (${users.length})`} className="lg:col-span-2">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-neutral-500"><tr><th className="pb-2">Name</th><th>Last sign-in</th><th>Role and access</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2 pr-3">{u.name}<span className="block text-xs text-neutral-500">{u.email}</span></td>
                  <td className="pr-3 text-xs text-neutral-500">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "Never"}</td>
                  <td>
                    <form action={setUserRole.bind(null, u.id)} className="flex items-center gap-2">
                      <select name="role" defaultValue={u.role} className={`${inputClass} w-40`} aria-label={`Role for ${u.name}`}>
                        {Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
                      <Button variant="secondary" disabled={u.id === me.id}>Save</Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div className="space-y-6">
          <Card title="Integrations">
            <ul className="space-y-3 text-sm">
              {integrations.map((i) => (
                <li key={i.name}>
                  <div className="flex items-center justify-between"><span className="font-medium">{i.name}</span><Badge tone={i.on ? "good" : "neutral"}>{i.on ? "Connected" : "Not set up"}</Badge></div>
                  <p className="truncate text-xs text-neutral-500">{i.note}</p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
              <form action={runJob.bind(null, "hubspotScan")}><Button variant="secondary">Run website and HubSpot scan</Button></form>
              <form action={runJob.bind(null, "metaScan")}><Button variant="secondary">Run Meta scan</Button></form>
              <form action={runJob.bind(null, "expiry")}><Button variant="secondary">Run expiry check</Button></form>
            </div>
          </Card>

          <Card title="Custom metadata fields">
            <ul className="mb-4 space-y-2 text-sm">
              {fields.length === 0 && <li className="text-neutral-500">No custom fields yet.</li>}
              {fields.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2">
                  <span>{f.name} <span className="text-xs text-neutral-500">{f.type.toLowerCase()}{f.required && ", required"}{f.options.length > 0 && `: ${f.options.join(", ")}`}</span></span>
                  <form action={deleteField.bind(null, f.id)}><button className="text-xs text-neutral-500 underline">Delete</button></form>
                </li>
              ))}
            </ul>
            <form action={createField} className="space-y-2">
              <Field label="Field name"><input name="name" required className={inputClass} placeholder="e.g. Photographer" /></Field>
              <Field label="Type">
                <select name="type" className={inputClass}><option value="TEXT">Text</option><option value="DATE">Date</option><option value="NUMBER">Number</option><option value="LIST">List</option><option value="PERSON">Person</option></select>
              </Field>
              <Field label="List options" hint="Comma separated, for list fields"><input name="options" className={inputClass} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="required" /> Required</label>
              <Button variant="secondary">Add field</Button>
            </form>
          </Card>
        </div>

        <Card title="Recent activity" className="lg:col-span-3">
          <ul className="space-y-1 text-xs text-neutral-600">
            {recent.map((e) => <li key={e.id}>{formatDate(e.createdAt)} · {e.user?.name ?? "System"} · {e.action} · {e.entity}</li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}
