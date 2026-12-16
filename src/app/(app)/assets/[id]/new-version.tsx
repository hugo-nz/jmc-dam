"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewVersion({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "uploading" | "error">("idle");

  async function upload(file: File) {
    setState("uploading");
    try {
      const init = await fetch(`/api/assets/${assetId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size }),
      });
      if (!init.ok) throw new Error();
      const { versionId, uploadUrl } = await init.json();
      const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      if (!put.ok) throw new Error();
      await fetch(`/api/uploads/${versionId}/complete`, { method: "POST" });
      setState("idle");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  return (
    <label className="mt-3 block cursor-pointer text-xs text-neutral-600 underline">
      {state === "uploading" ? "Uploading new version…" : state === "error" ? "Upload failed, try again" : "Upload a new version"}
      <input type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </label>
  );
}
