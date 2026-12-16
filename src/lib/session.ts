import { redirect } from "next/navigation";
import { getSession } from "./auth";
import { can, type Capability } from "./roles";

/** For pages and server actions: the signed-in user, optionally with a capability. */
export async function requireUser(capability?: Capability) {
  const session = await getSession();
  if (!session) redirect("/signin");
  if (capability && !can(session.user.role, capability)) redirect("/no-access");
  return session.user;
}
