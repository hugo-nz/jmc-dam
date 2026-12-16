import type { RightsRecord } from "@/generated/prisma/client";
import { CHANNEL_LABEL, CHANNELS } from "@/lib/assets";
import { Button, Field, inputClass } from "@/components/ui";

export const RIGHTS_TYPES = [
  ["MODEL_RELEASE", "Model release"],
  ["LOCATION_RELEASE", "Location release"],
  ["LICENCE", "Licence (photographer, stock, agency)"],
  ["CONSENT_FORM", "Consent form"],
  ["MUSIC_LICENCE", "Music licence"],
  ["OTHER", "Other"],
] as const;

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export function RightsFields({ record, children, submitLabel }: { record?: RightsRecord; children?: React.ReactNode; submitLabel: string }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          <select name="type" defaultValue={record?.type ?? "MODEL_RELEASE"} className={inputClass}>
            {RIGHTS_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Granted by" hint="The person or organisation giving permission">
          <input name="holder" required defaultValue={record?.holder} className={inputClass} />
        </Field>
        <Field label="Starts"><input type="date" name="startDate" required defaultValue={iso(record?.startDate) || iso(new Date())} className={inputClass} /></Field>
        <Field label="Expires" hint="Leave blank if perpetual"><input type="date" name="expiryDate" defaultValue={iso(record?.expiryDate)} className={inputClass} /></Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-neutral-700">Permitted channels</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CHANNELS.map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="channels" value={c} defaultChecked={record ? record.permittedChannels.includes(c) : c !== "SOCIAL_PAID" && c !== "PRINT"} />
              {CHANNEL_LABEL[c]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Territories" hint="Comma separated"><input name="territories" defaultValue={record?.territories.join(", ") ?? "Worldwide"} className={inputClass} /></Field>
      <Field label="Permitted uses"><textarea name="permittedUses" rows={2} defaultValue={record?.permittedUses ?? ""} className={inputClass} /></Field>
      <Field label="Restrictions"><textarea name="restrictions" rows={2} defaultValue={record?.restrictions ?? ""} className={inputClass} /></Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="guardianSigned" defaultChecked={record?.guardianSigned} /> Signed by a parent or guardian (required for anyone under 18)
      </label>
      <Field label="Signed document" hint={record?.documentS3Key ? "Uploading a new file replaces the current one" : "PDF or image, up to 25 MB"}>
        <input type="file" name="document" accept="application/pdf,image/*" className="text-sm" />
      </Field>
      {children}
      <Button>{submitLabel}</Button>
    </div>
  );
}
