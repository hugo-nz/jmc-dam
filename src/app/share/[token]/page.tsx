import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadGuestCollection } from "@/lib/guest";
import { formatDate } from "@/components/ui";

async function Guest({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await loadGuestCollection(token);
  if (!data) notFound();
  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">{data.collection.name}</h1>
      <p className="mt-1 text-sm text-neutral-500">Shared by JMC Academy · link expires {formatDate(data.share.expiresAt)}</p>
      <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {data.assets.map((a) => (
          <li key={a.id} className="overflow-hidden rounded-lg border border-neutral-200">
            <div className="aspect-[4/3] bg-neutral-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/share/${token}/${a.id}?preset=thumbnail`} alt="" className="h-full w-full object-cover" />
            </div>
            <div className="flex items-center justify-between p-3 text-sm">
              <span className="line-clamp-1">{a.title}</span>
              <a href={`/api/share/${token}/${a.id}?preset=web&download=1`} className="text-xs underline">Download</a>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default function GuestPage({ params }: PageProps<"/share/[token]">) {
  return <Suspense><Guest params={params} /></Suspense>;
}
