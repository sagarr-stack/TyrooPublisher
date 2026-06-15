# Tyroo Publisher Tracker – Setup Guide

## Prerequisites
- Node.js 18+ (install from https://nodejs.org)
- A PostgreSQL database (free: https://neon.tech or https://supabase.com)
- An SMTP email account (Gmail with App Password recommended)

---

## 1. Install Node.js (if not installed)
Download and install from: https://nodejs.org/en/download

---

## 2. Install dependencies
```bash
cd /Users/sagar/Development/TyrooPublisher
npm install
```

---

## 3. Set up environment variables
```bash
cp .env.example .env
```
Edit `.env` and fill in:

```env
# PostgreSQL connection string from Neon/Supabase
DATABASE_URL="postgresql://user:password@host/dbname?sslmode=require"

# Generate with: openssl rand -base64 32
NEXTAUTH_SECRET="your-random-secret"
NEXTAUTH_URL="http://localhost:3000"   # Change to your Vercel URL after deploy

# Gmail: enable 2FA → create App Password at myaccount.google.com/apppasswords
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USER="sagar.r@tyroo.com"
SMTP_PASS="your-gmail-app-password"
SMTP_FROM="sagar.r@tyroo.com"
EMAIL_CC="Mayur.r@tyroo.com"
```

---

## 4. Set up the database
```bash
npm run db:generate   # generate Prisma client
npm run db:push       # push schema to database
```

---

## 5. Run locally
```bash
npm run dev
```
Open http://localhost:3000 — you'll be redirected to `/login`.

First-time: create an account at `/signup` with your @tyroo.com email.

---

## 6. Deploy to Vercel

1. Push code to GitHub
2. Go to https://vercel.com → New Project → import your repo
3. Add all environment variables from `.env` in Vercel project settings
4. Update `NEXTAUTH_URL` to your Vercel URL (e.g. `https://tyroo-tracker.vercel.app`)
5. Deploy!

The `vercel.json` automatically runs `prisma generate` before build.

---

## App Structure

| Page | URL | Description |
|------|-----|-------------|
| Login | `/login` | @tyroo.com only |
| Signup | `/signup` | Register with @tyroo.com email |
| Dashboard | `/dashboard` | Overview & quick links |
| Publishers | `/publishers` | Publisher database + CRUD + email |
| Campaigns | `/campaigns` | Campaign database + CRUD + email |
| Briefs Tracker | `/briefs` | Brief management + auto email |
| Briefs Outreach | `/briefs-outreach` | Publisher outreach per brief |
| MOM Report | `/mom-report` | Purchase/budget tracking |
| Pub BD Outreach | `/publisher-outreach` | BD pipeline tracker |
| Client Reporting | `/client-reporting` | Report uploads by client |
| Email Logs | `/email-logs` | All emails sent from system |

---

## Key Features
- **Authentication**: Only @tyroo.com emails can register/login
- **Soft Delete**: Archive (status=0) preserves data, items disappear from view
- **Email**: All emails go through SMTP with from/to/cc/bcc + preview before send
- **Auto Email**: New briefs with Feasibility=Doable/In-Process auto-email all publishers in BCC
- **Import/Export**: CSV and Excel on all pages (PK column highlighted in blue)
- **Calculations**: MOM Report auto-calculates Budget/Cost/Margin based on model
- **Outreach Sync**: New publishers auto-added to Briefs Outreach tracker
