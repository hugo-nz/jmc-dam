# JMC Academy Digital Asset Library

A rights-aware digital asset management (DAM) platform for JMC Academy. It stores
approved photos, video and documents, tracks the releases, licences and consent
behind each one, syncs approved assets to HubSpot (which hosts the website and
marketing emails) and Meta, and records everywhere each asset is used.

**Core rule:** an asset can only leave the DAM when it is approved and every linked
rights record is current, permits the target channel, and (for minors) has a guardian
signature. See [`src/lib/rights.ts`](src/lib/rights.ts).

## Stack

| Layer | Choice |
| --- | --- |
| Web app and API | Next.js 16 (App Router, TypeScript) |
| Database | PostgreSQL 16, Prisma 7 |
| Files | Amazon S3 (MinIO locally), signed links only |
| Background jobs | pg-boss worker (`worker/`), queue stored in PostgreSQL |
| Sign-in | Microsoft Entra ID (JMC Microsoft 365 accounts) via NextAuth |
| Hosting (planned) | AWS ECS Fargate, Sydney region (ap-southeast-2) |

## Local development

Requires Node 22+ and PostgreSQL 16 (Docker Compose provides PostgreSQL and MinIO). Without Docker, set `STORAGE_DRIVER="local"` and `EMAIL_DRIVER="log"` and point `DATABASE_URL` at any PostgreSQL 16.

```bash
cp .env.example .env          # fill in Entra ID values
docker compose up -d          # PostgreSQL + MinIO (bucket jmc-dam)
npm install                   # also generates the Prisma client
npm run db:migrate            # apply migrations
npm run db:seed               # optional: sample assets, rights and usages
npm run dev                   # web app on http://localhost:3000
npm run worker                # background worker, in a second terminal
```

### Without Entra ID

Set `DEV_LOGIN="true"` and `NEXT_PUBLIC_DEV_LOGIN="true"` in `.env` to show a
**Development sign-in** button that signs you in as a sample admin. It is ignored
when `NODE_ENV=production`.

### Entra ID app registration

1. Register a single-tenant app in the JMC tenant.
2. Redirect URI: `http://localhost:3000/api/auth/callback/azure-ad` (plus the production URL).
3. Token configuration: add the **groups** claim to the ID token.
4. Put the object IDs of the DAM security groups in `ENTRA_GROUP_*`. Anyone not in a group signs in as a Viewer.

## Scripts

| Script | Does |
| --- | --- |
| `npm run dev` | Start the web app |
| `npm run worker` | Start the background worker |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Create or apply Prisma migrations |

## Screens

| Screen | What it does |
| --- | --- |
| Library | Search titles, tags, campus and custom metadata; filter by status, type, tag, collection, rights expiring |
| Upload | Drag and drop, straight to storage; each upload starts as a draft |
| Asset | Preview, per-channel share status with reasons, downloads, usage list, HubSpot/Meta copies, details and custom fields, tags, rights, collections, versions, history, approval |
| Rights | Releases, licences and consent forms; withdraw consent (takes linked assets down immediately) |
| People | Students, staff and talent; under-18 flag; consent history |
| Collections | Curated sets, with time-limited guest links for agencies (web-size, rights-cleared assets only) |
| Reports | Expired assets still in use, upcoming expiries, assets without rights, failed syncs; CSV export |
| Admin | Users and roles, custom metadata fields, integration status, run scans on demand |

## Background jobs (Sydney time)

| Time | Job |
| --- | --- |
| On upload | Fingerprint, renditions (thumbnail, web, Meta feed and story), EXIF/GPS stripped from renditions |
| On approval / new version | Sync to HubSpot Files (replace in place for new versions) |
| 1:00 | HubSpot usage scan (site pages, landing pages, blog posts, marketing emails) and website crawl |
| 1:30 | Meta ad creative scan |
| 2:00 | Expire lapsed rights, remove platform copies, email 60/30/7-day warnings |
| 3:00 | Mark usages not seen for 14 days as removed |

## Layout

```
prisma/schema.prisma        assets, versions, rights, consent, distributions, usage, audit, guest links
prisma/seed.ts              sample data with generated images
src/lib/rights.ts           sharing rule (tested)
src/lib/usage.ts            usage matching helpers (tested)
src/lib/hubspot.ts, meta.ts platform clients
src/lib/enforcement.ts      take-down on expiry or consent withdrawal
src/app/(app)/              signed-in screens
src/app/share/              guest collection pages
worker/jobs/                processing, HubSpot, Meta, usage scans, expiry
```

## Not yet verified against live services

The HubSpot and Meta clients follow the published APIs but have not been run
against JMC's accounts. AWS infrastructure (ECS, RDS, S3, SES) is not yet defined
as code.
