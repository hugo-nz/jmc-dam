import Link from "next/link";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/roles";
import { NavLinks } from "./nav-links";
import { SignOutButton } from "./sign-out";

export async function Nav() {
  const session = await getSession();
  if (!session) return null;
  const role = session.user.role;
  const links = [
    { href: "/", label: "Library" },
    ...(can(role, "asset.upload") ? [{ href: "/upload", label: "Upload" }] : []),
    { href: "/collections", label: "Collections" },
    { href: "/rights", label: "Rights" },
    { href: "/people", label: "People" },
    { href: "/reports", label: "Reports" },
    ...(can(role, "admin.settings") ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <div className="flex flex-1 items-center justify-between gap-6">
      <NavLinks links={links} />
      <div className="flex items-center gap-3 text-sm text-neutral-600">
        <span>
          {session.user.name} <span className="text-neutral-400">· {role.toLowerCase().replace("_", " ")}</span>
        </span>
        <SignOutButton />
      </div>
    </div>
  );
}

export function Brand() {
  return (
    <Link href="/" className="whitespace-nowrap font-semibold tracking-tight">
      JMC Asset Library
    </Link>
  );
}
