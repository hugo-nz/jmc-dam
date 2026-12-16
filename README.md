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

Requires Node 22+ and Docker.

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

## Layout

```
prisma/schema.prisma        assets, versions, rights, consent, distributions, usage, audit
src/lib/rights.ts           sharing rule (tested)
src/lib/roles.ts            Entra group to role mapping and permissions (tested)
src/lib/hubspot.ts          HubSpot Files API client
src/lib/storage.ts          S3 signed upload and download links
src/app/api/                upload, approval (queues HubSpot sync), share check, auth
worker/jobs/                processing and renditions, HubSpot sync and removal, nightly expiry
```

## Status

This is the foundation scaffold. Still to build: the full library UI (search,
tagging, collections, rights screens), HubSpot and Meta usage scans, Meta sharing,
video processing, email notifications and AWS infrastructure.
