"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function SignInButton() {
  const callbackUrl = useSearchParams().get("callbackUrl") ?? "/";
  const dev = process.env.NEXT_PUBLIC_DEV_LOGIN === "true";
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        onClick={() => signIn("azure-ad", { callbackUrl })}
        className="rounded-md bg-black px-5 py-3 font-medium text-white hover:bg-neutral-800"
      >
        Sign in with your JMC Microsoft account
      </button>
      {dev && (
        <button
          onClick={() => signIn("dev", { role: "ADMIN", callbackUrl })}
          className="text-sm text-neutral-500 underline"
        >
          Development sign-in (local only)
        </button>
      )}
    </div>
  );
}

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">
        JMC Academy Digital Asset Library
      </h1>
      <Suspense>
        <SignInButton />
      </Suspense>
    </main>
  );
}
