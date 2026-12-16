// Sample data for local development: `npm run db:seed`. Names are fictional.
import "dotenv/config";
import { prisma } from "../src/lib/db";

const day = 24 * 60 * 60 * 1000;
const fromNow = (days: number) => new Date(Date.now() + days * day);

async function main() {
  const owner = await prisma.user.upsert({
    where: { entraId: "dev-RIGHTS_MANAGER" },
    create: { entraId: "dev-RIGHTS_MANAGER", email: "rights_manager@dev.local", name: "Dev rights manager", role: "RIGHTS_MANAGER" },
    update: {},
  });

  const samples = [
    { title: "Open day 2026, audio studio tour", type: "IMAGE", status: "APPROVED", expiresIn: 400, channels: ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID"], usages: 4 },
    { title: "Film graduate showcase, red carpet", type: "IMAGE", status: "APPROVED", expiresIn: 21, channels: ["WEBSITE", "EMAIL"], usages: 3 },
    { title: "Game design lab, students at work", type: "IMAGE", status: "IN_REVIEW", expiresIn: 700, channels: ["WEBSITE", "SOCIAL_ORGANIC"], usages: 0 },
    { title: "Music performance, Sydney campus gig", type: "VIDEO", status: "APPROVED", expiresIn: 55, channels: ["WEBSITE", "SOCIAL_ORGANIC", "SOCIAL_PAID"], usages: 2 },
    { title: "Animation class, Melbourne campus", type: "IMAGE", status: "EXPIRED", expiresIn: -10, channels: ["WEBSITE"], usages: 1 },
    { title: "Course guide 2027 cover", type: "DOCUMENT", status: "DRAFT", expiresIn: null, channels: ["PRINT", "WEBSITE"], usages: 0 },
  ] as const;

  const locations = [
    { type: "WEB_PAGE", ref: "https://www.example.edu.au/courses/audio", title: "Audio engineering course page" },
    { type: "LANDING_PAGE", ref: "https://www.example.edu.au/open-day", title: "Open day landing page" },
    { type: "MARKETING_EMAIL", ref: "hubspot-email-12345", title: "December enquiry nurture email" },
    { type: "BLOG_POST", ref: "https://www.example.edu.au/blog/graduate-stories", title: "Graduate stories blog" },
  ] as const;

  for (const [i, s] of samples.entries()) {
    const asset = await prisma.asset.create({
      data: { title: s.title, type: s.type, status: s.status, ownerId: owner.id, campus: i % 2 ? "Melbourne" : "Sydney" },
    });
    const rights = await prisma.rightsRecord.create({
      data: {
        type: "MODEL_RELEASE", holder: `Sample person ${i + 1}`, startDate: fromNow(-200),
        expiryDate: s.expiresIn === null ? null : fromNow(s.expiresIn), permittedChannels: [...s.channels],
      },
    });
    await prisma.assetRight.create({ data: { assetId: asset.id, rightsRecordId: rights.id } });
    for (const loc of locations.slice(0, s.usages)) {
      await prisma.usage.create({
        data: { assetId: asset.id, locationType: loc.type, locationRef: loc.ref, title: loc.title, method: "HUBSPOT_SCAN" },
      });
    }
  }
  console.log(`Seeded ${samples.length} assets`);
}

main().finally(() => prisma.$disconnect());
