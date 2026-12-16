"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { cx } from "@/components/ui";

type Item = { name: string; size: number; state: "queued" | "uploading" | "done" | "error"; assetId?: string; error?: string };

async function uploadOne(file: File, onDone: (assetId: string) => void) {
  const init = await fetch("/api/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
    }),
  });
  if (!init.ok) throw new Error(`Could not start upload (${init.status})`);
  const { assetId, versionId, uploadUrl } = await init.json();
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  const done = await fetch(`/api/uploads/${versionId}/complete`, { method: "POST" });
  if (!done.ok) throw new Error("Upload finished but processing could not start");
  onDone(assetId);
}

export function Uploader() {
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const start = useCallback((files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    setItems((prev) => [...list.map((f) => ({ name: f.name, size: f.size, state: "queued" as const })), ...prev]);
    list.forEach((file) => {
      const update = (patch: Partial<Item>) =>
        setItems((prev) => prev.map((it) => (it.name === file.name && it.size === file.size ? { ...it, ...patch } : it)));
      update({ state: "uploading" });
      uploadOne(file, (assetId) => update({ state: "done", assetId })).catch((e: Error) => update({ state: "error", error: e.message }));
    });
  }, []);

  return (
    <div className="space-y-6">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); start(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed bg-white p-12 text-center",
          over ? "border-neutral-900 bg-neutral-50" : "border-neutral-300",
        )}
      >
        <p className="text-base font-medium">Drop photos, video, audio or documents here</p>
        <p className="mt-1 text-sm text-neutral-500">or click to choose files</p>
        <input ref={input} type="file" multiple hidden onChange={(e) => start(e.target.files)} />
      </div>

      {items.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {items.map((it) => (
            <li key={`${it.name}-${it.size}`} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
              <span className="truncate">{it.name} <span className="text-neutral-400">({(it.size / 1048576).toFixed(1)} MB)</span></span>
              {it.state === "done" && it.assetId ? (
                <Link href={`/assets/${it.assetId}`} className="whitespace-nowrap font-medium text-emerald-700 underline">Uploaded: add details</Link>
              ) : it.state === "error" ? (
                <span className="text-red-600">{it.error}</span>
              ) : (
                <span className="text-neutral-500">{it.state === "uploading" ? "Uploading…" : "Waiting…"}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
