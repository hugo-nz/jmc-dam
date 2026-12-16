import type { NextAuthOptions } from "next-auth";
import AzureADProvider from "next-auth/providers/azure-ad";
import CredentialsProvider from "next-auth/providers/credentials";
import { getServerSession } from "next-auth";
import { prisma } from "./db";
import { roleFromGroups } from "./roles";
import type { Role } from "@/generated/prisma/enums";

// Staff sign in with JMC Microsoft 365 accounts (Microsoft Entra ID).
// Configure the app registration to emit the "groups" claim in the ID token;
// group object IDs map to roles through ENTRA_GROUP_* variables.
/** Local development only: sign in as a sample user without Entra ID. */
export const devLoginEnabled =
  process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";

const devProvider = CredentialsProvider({
  id: "dev",
  name: "Development sign-in",
  credentials: { role: { label: "Role", type: "text" } },
  async authorize(credentials) {
    if (!devLoginEnabled) return null;
    const roles: Role[] = ["ADMIN", "RIGHTS_MANAGER", "PUBLISHER", "CONTRIBUTOR", "VIEWER"];
    const role = roles.find((r) => r === credentials?.role) ?? "ADMIN";
    const user = await prisma.user.upsert({
      where: { entraId: `dev-${role}` },
      create: { entraId: `dev-${role}`, email: `${role.toLowerCase()}@dev.local`, name: `Dev ${role.toLowerCase().replace("_", " ")}`, role },
      update: { lastLoginAt: new Date() },
    });
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  },
});

export const authOptions: NextAuthOptions = {
  providers: [
    AzureADProvider({
      clientId: process.env.ENTRA_CLIENT_ID ?? "",
      clientSecret: process.env.ENTRA_CLIENT_SECRET ?? "",
      tenantId: process.env.ENTRA_TENANT_ID,
    }),
    ...(devLoginEnabled ? [devProvider] : []),
  ],
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, profile, user, account }) {
      if (account?.provider === "dev" && user) {
        token.userId = user.id;
        token.role = (user as { role?: Role }).role;
        return token;
      }
      if (profile) {
        const claims = profile as Record<string, unknown>;
        const entraId = String(claims.oid ?? claims.sub);
        const email = String(claims.email ?? claims.preferred_username ?? "").toLowerCase();
        const role = roleFromGroups(claims.groups as string[] | undefined, {
          ADMIN: process.env.ENTRA_GROUP_ADMIN,
          RIGHTS_MANAGER: process.env.ENTRA_GROUP_RIGHTS_MANAGER,
          PUBLISHER: process.env.ENTRA_GROUP_PUBLISHER,
          CONTRIBUTOR: process.env.ENTRA_GROUP_CONTRIBUTOR,
        });
        const user = await prisma.user.upsert({
          where: { entraId },
          create: { entraId, email, name: String(claims.name ?? email), role, lastLoginAt: new Date() },
          update: { email, role, lastLoginAt: new Date() },
        });
        token.userId = user.id;
        token.role = user.role;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.userId as string;
      session.user.role = token.role as Role;
      return session;
    },
  },
};

export function getSession() {
  return getServerSession(authOptions);
}
