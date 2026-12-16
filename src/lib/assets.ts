import type { Prisma } from "@/generated/prisma/client";
import type { AssetStatus, AssetType, Channel } from "@/generated/prisma/enums";
import { prisma } from "./db";
import { checkShare, type RightsInput, type ShareCheckResult } from "./rights";

export const CHANNELS: Channel[] = ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID", "PRINT", "INTERNAL"];

export const CHANNEL_LABEL: Record<Channel, string> = {
  WEBSITE: "Website",
  EMAIL: "Email",
  SOCIAL_ORGANIC: "Social (organic)",
  SOCIAL_PAID: "Social (paid)",
  PRINT: "Print",
  INTERNAL: "Internal",
};

export const STATUS_LABEL: Record<AssetStatus, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In review",
  APPROVED: "Approved",
  RESTRICTED: "Restricted",
  EXPIRED: "Expired",
  ARCHIVED: "Archived",
};

type AssetRightWithRecord = Prisma.AssetRightGetPayload<{ include: { rightsRecord: true; person: true } }>;

export function toRightsInput(rights: AssetRightWithRecord[]): RightsInput[] {
  return rights.map((ar) => ({ ...ar.rightsRecord, coversMinor: ar.person?.isMinor ?? false }));
}

export function shareStatusByChannel(
  status: AssetStatus,
  rights: AssetRightWithRecord[],
  now = new Date(),
): Record<Channel, ShareCheckResult> {
  const input = { status, rights: toRightsInput(rights) };
  return Object.fromEntries(CHANNELS.map((c) => [c, checkShare(input, c, now)])) as Record<Channel, ShareCheckResult>;
}

export interface LibraryFilters {
  q?: string;
  status?: AssetStatus;
  type?: AssetType;
  tag?: string;
  collection?: string;
  expiring?: boolean;
  page?: number;
}

export const PAGE_SIZE = 48;

export function libraryWhere(f: LibraryFilters, now = new Date()): Prisma.AssetWhereInput {
  const and: Prisma.AssetWhereInput[] = [];
  if (f.q) {
    const q = f.q.trim();
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { campus: { contains: q, mode: "insensitive" } },
        { course: { contains: q, mode: "insensitive" } },
        { tags: { some: { tag: { name: { contains: q, mode: "insensitive" } } } } },
        { metadata: { some: { value: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }
  if (f.status) and.push({ status: f.status });
  else and.push({ status: { not: "ARCHIVED" } });
  if (f.type) and.push({ type: f.type });
  if (f.tag) and.push({ tags: { some: { tagId: f.tag } } });
  if (f.collection) and.push({ collections: { some: { collectionId: f.collection } } });
  if (f.expiring) {
    const in60 = new Date(now.getTime() + 60 * 86400000);
    and.push({ rights: { some: { rightsRecord: { withdrawnAt: null, expiryDate: { gt: now, lte: in60 } } } } });
  }
  return { AND: and };
}

export async function searchAssets(f: LibraryFilters) {
  const where = libraryWhere(f);
  const page = Math.max(1, f.page ?? 1);
  const [items, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        tags: { include: { tag: true }, take: 4 },
        rights: { include: { rightsRecord: true } },
        _count: { select: { usages: { where: { removedAt: null } } } },
      },
    }),
    prisma.asset.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function audit(userId: string | null, action: string, entity: string, entityId: string, before?: unknown, after?: unknown) {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      entity,
      entityId,
      before: before === undefined ? undefined : (before as Prisma.InputJsonValue),
      after: after === undefined ? undefined : (after as Prisma.InputJsonValue),
    },
  });
}
