import type { Role } from "@/generated/prisma/enums";

// Highest role wins when a user is in several Entra groups.
const ORDER: Role[] = ["ADMIN", "RIGHTS_MANAGER", "PUBLISHER", "CONTRIBUTOR", "VIEWER"];

export function roleFromGroups(
  groups: string[] | undefined,
  mapping: Partial<Record<Role, string | undefined>>,
): Role {
  const set = new Set(groups ?? []);
  for (const role of ORDER) {
    const groupId = mapping[role];
    if (groupId && set.has(groupId)) return role;
  }
  return "VIEWER";
}

const CAPABILITIES = {
  "asset.upload": ["ADMIN", "RIGHTS_MANAGER", "CONTRIBUTOR", "PUBLISHER"],
  "asset.approve": ["ADMIN", "RIGHTS_MANAGER"],
  "rights.edit": ["ADMIN", "RIGHTS_MANAGER"],
  "asset.share": ["ADMIN", "RIGHTS_MANAGER", "PUBLISHER"],
  "usage.record": ["ADMIN", "RIGHTS_MANAGER", "PUBLISHER"],
  "admin.settings": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Capability = keyof typeof CAPABILITIES;

export function can(role: Role, capability: Capability): boolean {
  return (CAPABILITIES[capability] as readonly Role[]).includes(role);
}
