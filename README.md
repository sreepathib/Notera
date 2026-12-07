<div align="center">
  <img src="public/notebook.svg" alt="Notera notebook logo" width="84" height="84" />
  <h1>Notera</h1>
  <p><strong>Knowledge, together.</strong></p>
  <p>A shared notebook for students. Less searching, more learning.</p>
  <p>
    <a href="https://notera-six-nu.vercel.app"><img alt="Live application" src="https://img.shields.io/badge/Explore_Notera-203B57?style=for-the-badge&logo=vercel&logoColor=white" /></a>
    <a href="https://github.com/sreepathib/Notera/issues"><img alt="Feedback and issues" src="https://img.shields.io/badge/Share_Feedback-F4F1E8?style=for-the-badge&logo=github&logoColor=203B57" /></a>
  </p>
  <p>
    <img alt="React" src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
    <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" />
    <img alt="Supabase" src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" />
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
    <img alt="Vercel" src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" />
  </p>
  <p>
    <a href="#features">Features</a> ·
    <a href="#how-it-works">How it works</a> ·
    <a href="#getting-started">Getting started</a> ·
    <a href="#hosted-setup">Hosted setup</a> ·
    <a href="#testing">Testing</a>
  </p>
</div>

---

## Why Notera?

Class notes often disappear into group chats, scattered photos and endless conversations. When a student misses a class or needs to revise a chapter, finding the right page becomes a task of its own.

**Notera turns that scattered material into a shared, organised notebook.** Students can build a private library together, contribute notes, and request exactly what is missing — without searching through hundreds of messages.

Built for NIAT's **Solvers League**, Notera is a student-led project intended to grow through real student feedback.

> **Try it:** [Open Notera](https://notera-six-nu.vercel.app) and select **Explore demo** for a read-only sample notebook without signing in.

## Features

| Feature | What it does |
| :--- | :--- |
| **Private study groups** | Create a notebook for your circle and invite friends with a code or link. |
| **Structured library** | Organise materials by subject, chapter and topic. |
| **Notes and PDFs** | Share handwritten note images and PDF documents. |
| **Chapter overviews** | See available notes and outstanding requests in one place. |
| **Missing-page requests** | Request an absent page or topic and let another member contribute it. |
| **Automatic updates** | Keep the shared notebook updated across devices. |
| **Accounts and profiles** | Sign in with Google or email/password in hosted mode; manage your profile. |
| **Group controls** | Manage memberships and revoke invitations as a group owner. |
| **Read-only demo** | Explore a separate sample notebook without accessing private account data. |

## How it works

```text
Class 12 Science
├── Physics
│   └── Ray Optics
│       ├── Refraction at spherical surfaces
│       │   ├── Page 1
│       │   ├── Page 2
│       │   └── Page 3
│       └── Lens formula derivation
│           ├── Page 1
│           ├── Page 2  ← requested
│           └── Page 3
├── Chemistry
└── Mathematics
```

1. Create a private notebook and invite your study group.
2. Add subjects, chapters and topics.
3. Upload notes and give handwritten pages their proper page numbers.
4. Request any missing page and let a friend fill the gap.
5. Revisit the complete chapter whenever you need it.

## Architecture

```mermaid
flowchart LR
    U[Students] --> A[React + TypeScript]
    A --> H[Vite application]
    H --> S[Supabase Auth]
    H --> D[PostgreSQL / RPCs]
    H --> F[Private Storage]
    H --> R[Realtime updates]
```

| Layer | Technology |
| :--- | :--- |
| Interface | React, TypeScript |
| Build tooling | Vite |
| Hosted authentication | Supabase Auth |
| Database | PostgreSQL |
| Hosted files | Supabase Storage |
| Synchronisation | Supabase Realtime and refresh polling |
| Local development | Node.js and PGlite |
| Deployment | Vercel |
| Browser testing | Playwright |

## Getting started

### Prerequisites

- Node.js **22.12 or newer**
- npm
- Git

```bash
git clone https://github.com/sreepathib/Notera.git
cd Notera
npm install
npm run dev
```

Open the **Local** URL printed in the terminal. To test on two phones, connect both to the computer's Wi-Fi and use the printed **Network** address. Invitations use the same address as the browser that creates them.

Local mode uses an isolated, HTTP-only development session, a persistent embedded PostgreSQL database (PGlite) and private file bytes. It does not provide Google or email account authentication. Do not expose the local development server as a production service. Data lives in the ignored `.koottu-data/` directory; the app checks for changes every two seconds while visible. Keep the development server running during tests.

Enter a display name and study-group name to start with an empty notebook. Returning members can switch between groups from the navigation. For hosted accounts and real cross-network sharing, configure Supabase below.

### Two-device walkthrough

1. On device A, create a notebook, subject, chapter and topic. Choose **Add notes → Gallery**, select two photos, set their page numbers to **1** and **3**, and save.
2. Tap **Request page 2 → Send request**. Choose **Invite friends** and copy or share the link.
3. Open that link on device B, join with a second name, open the topic and select **Add page 2**. Choose the photo and save.
4. Check that device A's overview updates. Open the reader and refresh both devices: each should retain its membership and show pages **1, 2, 3**.

## Hosted setup

Use your own Supabase project for a hosted deployment.

### 1. Configure authentication

- Enable **Email** in Supabase Authentication → Providers, and require email confirmation. Configure a production SMTP provider for verification and password recovery emails.
- Enable **Google** and enter the OAuth Client ID and Client Secret from Google Cloud Console. Register the Supabase callback as an authorised redirect URI in Google Cloud: `https://<project-ref>.supabase.co/auth/v1/callback`.
- In Supabase Authentication → URL Configuration, set the Site URL to your deployed app origin and allow the local development and deployed origins as redirect URLs. Notera redirects OAuth, verification and recovery flows back to the current app origin.
- Configure the OAuth audience and publishing status appropriately before allowing public registration.

### 2. Apply database migrations

Run these SQL files in order using the Supabase SQL Editor:

| Order | Migration |
| :--- | :--- |
| 001 | [Initial notebook schema](supabase/migrations/001_koottu_notes.sql) |
| 002 | [Empty notebooks](supabase/migrations/002_blank_notebooks.sql) |
| 003 | [Accounts, groups and invitations](supabase/migrations/003_accounts_and_groups.sql) |

Existing installations that already applied the first two migrations only need the third. Do not reapply successful migrations unnecessarily.

### 3. Configure environment variables

Copy `.env.example` to `.env.local`.

```bash
# macOS / Linux
cp .env.example .env.local
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env.local
```

Fill in the following values using your Supabase project settings:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

These are browser-facing configuration values. Never put a Supabase secret/service-role key, Google Client Secret or database password in a `VITE_` variable or frontend code. Restart Vite after changing the environment.

### 4. Deploy

```bash
npm run build
```

Publish `dist/` to an HTTPS static host, such as Vercel. Set both environment variables at build time, and configure the matching deployed origin in Supabase URL Configuration.

## Security and privacy

The hosted application uses authenticated RPCs for notebook access and membership-aware policies for private note and avatar storage. Profile rows are self-readable and group member payloads omit email addresses.

- Group owners can rename or delete groups, remove members, and create or revoke invitations.
- Invitations expire after 14 days.
- Account deletion transfers owned groups to another existing member, or deletes groups without remaining members.
- Existing anonymous hosted sessions must be linked to a verified account before accessing group data; linking preserves memberships.
- Demo material in `public/samples/` is bundled separately from private student uploads.
- Local development data is not imported into hosted accounts.

The implementation is not a substitute for a security audit. Verify access restrictions with separate accounts before a public rollout. Share only materials you have permission to distribute.

## Project structure

```text
Notera/
├── public/                 Logo and bundled demo materials
├── src/
│   ├── App.tsx             Main notebook experience
│   ├── Auth.tsx            Account authentication
│   ├── ProfileSettings.tsx Account and profile settings
│   ├── Reader.tsx          Note reader
│   ├── Upload.tsx          Note uploads
│   ├── api.ts              Local and hosted data access
│   ├── curriculum.ts       Curriculum suggestions
│   ├── demo.ts             Read-only demo data
│   └── style.css           Application styling
├── server/                 Local development backend
├── supabase/migrations/    Database migrations
└── tests/                  Integration and browser tests
```

## Testing

```bash
npm run lint
npm run check
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

| Command | Purpose |
| :--- | :--- |
| `npm run lint` | ESLint checks |
| `npm run check` | TypeScript validation |
| `npm test` | PGlite integration tests |
| `npm run test:e2e` | Isolated Chromium browser tests |
| `npm run build` | Production bundle verification |

Integration coverage includes group memberships, invite revocation, owner permissions, account deletion and ownership transfer, private file access, duplicate requests, atomic uploads, retries and PDF requests.

<details>
<summary><strong>Hosted release checklist</strong></summary>

- [ ] Register using email/password, verify email and confirm session persistence.
- [ ] Test Google sign-in, sign-out and password recovery.
- [ ] Create a group with account A and join via invitation with account B.
- [ ] Verify both members can read authorised notes.
- [ ] Verify removed members cannot access notes or attachments or reuse revoked/expired invitations, including via direct RPC and Storage requests.
- [ ] Confirm member listings omit emails and the demo remains isolated and read-only.

</details>

## What's next?

- Collect feedback from students using real study groups.
- Improve the mobile note-sharing and reading experience based on feedback.
- Complete hosted authentication, privacy and security validation before a wider rollout.

Ideas and bug reports are welcome in [GitHub Issues](https://github.com/sreepathib/Notera/issues).

## Curriculum references

Class 12 suggestions draw on NCERT textbooks and CBSE syllabi. Topic prompts are short labels for class notes.

[NCERT textbooks](https://ncert.nic.in/textbook.php) · [CBSE Class XII Chemistry](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Chemistry_SecP2_2026-27.pdf) · [CBSE Class XII Mathematics](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Maths_SecP2_2026-27.pdf)

---

<div align="center">
  <strong>Built by a student, for students.</strong>
  <p>Developed by <a href="https://github.com/sreepathib">Sreepathi B</a> · <a href="https://sreepathi.me">Portfolio</a></p>
  <p><a href="https://notera-six-nu.vercel.app">Notera — Knowledge, together.</a></p>
</div>
