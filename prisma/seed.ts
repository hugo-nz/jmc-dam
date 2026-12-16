// Sample data for local development: `npm run db:seed`. Names and URLs are fictional.
// Generates placeholder images, stores them with the configured storage driver
// and runs the normal processing job so thumbnails and renditions exist.
import "dotenv/config";
import sharp from "sharp";
import { prisma } from "../src/lib/db";
import { originalKey, putObject } from "../src/lib/storage";
import { processAsset } from "../worker/jobs/process-asset";
import type { AssetStatus, Channel } from "../src/generated/prisma/enums";

const day = 86400000;
const fromNow = (d: number) => new Date(Date.now() + d * day);

async function placeholder(label: string, hue: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue},55%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},60%,25%)"/>
    </linearGradient></defs>
    <rect width="1600" height="1200" fill="url(#g)"/>
    <circle cx="1250" cy="300" r="220" fill="rgba(255,255,255,0.12)"/>
    <text x="80" y="1080" font-family="Arial" font-size="84" font-weight="700" fill="white">${label}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

async function main() {
  if (await prisma.asset.count()) {
    console.log("Database already has assets; skipping seed.");
    return;
  }
  const users = Object.fromEntries(
    await Promise.all(
      (["ADMIN", "RIGHTS_MANAGER", "PUBLISHER", "CONTRIBUTOR"] as const).map(async (role) => [
        role,
        await prisma.user.upsert({
          where: { entraId: `dev-${role}` },
          create: { entraId: `dev-${role}`, email: `${role.toLowerCase()}@dev.local`, name: `Dev ${role.toLowerCase().replace("_", " ")}`, role },
          update: {},
        }),
      ]),
    ),
  );

  await prisma.metadataField.createMany({
    data: [
      { name: "Photographer", type: "TEXT", options: [] },
      { name: "Shoot date", type: "DATE", options: [] },
      { name: "Faculty", type: "LIST", options: ["Audio", "Film and TV", "Games and Design", "Music", "Animation", "Entertainment Business"] },
    ],
  });

  const person = (name: string, relationship: "STUDENT" | "STAFF" | "TALENT", isMinor = false) =>
    prisma.person.create({ data: { name, relationship, isMinor, studentId: relationship === "STUDENT" ? `S${Math.floor(100000 + Math.random() * 899999)}` : null } });
  const [alex, priya, tom, mia, jordan] = await Promise.all([
    person("Alex Nguyen", "STUDENT"), person("Priya Sharma", "STUDENT"), person("Tom Walker", "STAFF"),
    person("Mia Rossi", "STUDENT", true), person("Jordan Lee", "TALENT"),
  ]);

  const ALL: Channel[] = ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID", "PRINT", "INTERNAL"];
  const samples: {
    title: string; faculty: string; status: AssetStatus; hue: number; campus: string;
    people: { p: typeof alex; expires: number | null; channels: Channel[]; withdrawn?: boolean; guardian?: boolean }[];
    tags: string[]; usages: [string, string, string][]; hubspot?: boolean;
  }[] = [
    { title: "Open day 2026, audio studio tour", faculty: "Audio", status: "APPROVED", hue: 210, campus: "Sydney",
      people: [{ p: alex, expires: 400, channels: ALL }], tags: ["open day", "studio"], hubspot: true,
      usages: [["WEB_PAGE", "https://www.example.edu.au/courses/audio-engineering", "Audio engineering course page"], ["LANDING_PAGE", "https://www.example.edu.au/open-day", "Open day landing page"], ["MARKETING_EMAIL", "hubspot:marketing_email:4821", "December enquiry nurture email"]] },
    { title: "Film graduate showcase, red carpet", faculty: "Film and TV", status: "APPROVED", hue: 350, campus: "Melbourne",
      people: [{ p: priya, expires: 21, channels: ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC"] }], tags: ["graduates", "events"], hubspot: true,
      usages: [["BLOG_POST", "https://www.example.edu.au/blog/graduate-showcase", "Graduate showcase recap"], ["WEB_PAGE", "https://www.example.edu.au/courses/film", "Film and TV course page"]] },
    { title: "Game design lab, students at work", faculty: "Games and Design", status: "IN_REVIEW", hue: 140, campus: "Brisbane",
      people: [{ p: mia, expires: 700, channels: ["WEBSITE", "SOCIAL_ORGANIC"], guardian: false }], tags: ["classroom", "games"], usages: [] },
    { title: "Music performance, Sydney campus gig", faculty: "Music", status: "APPROVED", hue: 280, campus: "Sydney",
      people: [{ p: jordan, expires: 55, channels: ALL }, { p: tom, expires: 900, channels: ALL }], tags: ["performance", "music"], hubspot: true,
      usages: [["META_AD", "meta:creative:2384701", "Semester 1 intake carousel ad"]] },
    { title: "Animation class, Melbourne campus", faculty: "Animation", status: "EXPIRED", hue: 30, campus: "Melbourne",
      people: [{ p: alex, expires: -12, channels: ["WEBSITE"] }], tags: ["classroom"],
      usages: [["WEB_PAGE", "https://www.example.edu.au/courses/animation", "Animation course page"]] },
    { title: "Entertainment business guest lecture", faculty: "Entertainment Business", status: "EXPIRED", hue: 190, campus: "Sydney",
      people: [{ p: priya, expires: 300, channels: ALL, withdrawn: true }], tags: ["lecture"], usages: [] },
    { title: "Campus courtyard at golden hour", faculty: "Audio", status: "APPROVED", hue: 45, campus: "Brisbane",
      people: [], tags: ["campus"], usages: [] },
    { title: "Course guide 2027 cover", faculty: "Film and TV", status: "DRAFT", hue: 0, campus: "Sydney",
      people: [], tags: ["print"], usages: [] },
  ];

  const fields = await prisma.metadataField.findMany();
  const faculty = fields.find((f) => f.name === "Faculty")!;
  const photographer = fields.find((f) => f.name === "Photographer")!;
  const collection = await prisma.collection.create({ data: { name: "Open day 2027 kit", description: "Hero images for open day pages, emails and ads", ownerId: users.PUBLISHER.id } });

  for (const [i, s] of samples.entries()) {
    const asset = await prisma.asset.create({
      data: { title: s.title, type: "IMAGE", status: "DRAFT", ownerId: users.CONTRIBUTOR.id, campus: s.campus, description: `Sample image for the ${s.faculty} faculty.` },
    });
    const name = `${s.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`;
    const key = originalKey(asset.id, 1, name);
    const bytes = await placeholder(s.title.split(",")[0], s.hue);
    await putObject(key, bytes, "image/jpeg");
    const v = await prisma.assetVersion.create({
      data: { assetId: asset.id, versionNumber: 1, s3Key: key, originalName: name, mimeType: "image/jpeg", sizeBytes: BigInt(bytes.length), sha256: "pending", uploadedById: users.CONTRIBUTOR.id },
    });
    await processAsset({ versionId: v.id }).catch(() => prisma.asset.update({ where: { id: asset.id }, data: { currentVersionId: v.id } }));
    await prisma.asset.update({ where: { id: asset.id }, data: { status: s.status, currentVersionId: v.id } });

    await prisma.assetMetadata.createMany({ data: [{ assetId: asset.id, fieldId: faculty.id, value: s.faculty }, { assetId: asset.id, fieldId: photographer.id, value: "Sam Carter Photography" }] });
    for (const t of s.tags) {
      const tag = await prisma.tag.upsert({ where: { vocabulary_name: { vocabulary: "subject", name: t } }, create: { vocabulary: "subject", name: t }, update: {} });
      await prisma.assetTag.create({ data: { assetId: asset.id, tagId: tag.id } });
    }
    const campusTag = await prisma.tag.upsert({ where: { vocabulary_name: { vocabulary: "campus", name: s.campus.toLowerCase() } }, create: { vocabulary: "campus", name: s.campus.toLowerCase() }, update: {} });
    await prisma.assetTag.create({ data: { assetId: asset.id, tagId: campusTag.id } });

    if (s.title.startsWith("Campus courtyard")) {
      const lic = await prisma.rightsRecord.create({ data: { type: "LICENCE", holder: "Sam Carter Photography", startDate: fromNow(-100), expiryDate: null, permittedChannels: ALL, permittedUses: "Unlimited use by JMC Academy" } });
      await prisma.assetRight.create({ data: { assetId: asset.id, rightsRecordId: lic.id } });
    }
    for (const r of s.people) {
      const record = await prisma.rightsRecord.create({
        data: {
          type: "MODEL_RELEASE", holder: r.p.name, startDate: fromNow(-200), expiryDate: r.expires === null ? null : fromNow(r.expires),
          permittedChannels: r.channels, guardianSigned: r.guardian ?? !r.p.isMinor, withdrawnAt: r.withdrawn ? fromNow(-3) : null,
        },
      });
      await prisma.assetRight.create({ data: { assetId: asset.id, rightsRecordId: record.id, personId: r.p.id } });
      await prisma.consentEvent.create({ data: { personId: r.p.id, rightsRecordId: record.id, action: "GRANTED", recordedById: users.RIGHTS_MANAGER.id, occurredAt: fromNow(-200) } });
      if (r.withdrawn) {
        await prisma.consentEvent.create({ data: { personId: r.p.id, rightsRecordId: record.id, action: "WITHDRAWN", recordedById: users.RIGHTS_MANAGER.id, note: "Student emailed student services asking to be removed", occurredAt: fromNow(-3) } });
      }
    }
    let distributionId: string | undefined;
    if (s.hubspot) {
      const d = await prisma.distribution.create({
        data: { assetId: asset.id, versionId: v.id, platform: "HUBSPOT", account: "default", externalId: String(90000 + i), externalUrl: `https://12345.fs1.hubspotusercontent-na1.net/hubfs/12345/DAM/${name}`, status: "LIVE", pushedAt: fromNow(-30) },
      });
      distributionId = d.id;
    }
    for (const [type, ref, title] of s.usages) {
      await prisma.usage.create({
        data: {
          assetId: asset.id, distributionId: type === "META_AD" ? undefined : distributionId, locationType: type as never, locationRef: ref, title,
          method: type === "META_AD" ? "META_SCAN" : "HUBSPOT_SCAN", firstSeenAt: fromNow(-25), lastSeenAt: fromNow(-1),
        },
      });
    }
    if (i < 4 || i === 6) await prisma.collectionAsset.create({ data: { collectionId: collection.id, assetId: asset.id } });
  }
  console.log(`Seeded ${samples.length} assets with images, rights, people and usage`);
}

main().finally(() => prisma.$disconnect());
