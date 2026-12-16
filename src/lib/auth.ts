import type { NextAuthOptions } from "next-auth";
import AzureADProvider from "next-auth/providers/azure-ad";
import { getServerSession } from "next-auth";
import { prisma } from "./db";
import { roleFromGroups } from "./roles";
import type { Role } from "@/generated/prisma/enums";

// Staff sign in with JMC Microsoft 365 accounts (Microsoft Entra ID).
// Configure the app registration to emit the "groups" claim in the ID token;
// group object IDs map to roles through ENTRA_GROUP_* variables.
export const authOptions: NextAuthOptions = {
  providers: [
    AzureADProvider({
      clientId: process.env.ENTRA_CLIENT_ID ?? "",
      clientSecret: process.env.ENTRA_CLIENT_SECRET ?? "",
      tenantId: process.env.ENTRA_TENANT_ID,
    }),
  ],
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, profile }) {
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
