"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button onClick={() => signOut({ callbackUrl: "/signin" })} className="rounded-md px-2 py-1 hover:bg-neutral-100">
      Sign out
    </button>
  );
}
