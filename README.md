# Notera

**Knowledge, together.** Notera is a private study-group platform for organizing class notes, sharing attachments, and requesting missing pages. It is built with React, TypeScript, Vite, and Supabase.

## Start locally

Use Node.js 22.12 or newer. From this directory, run:

```powershell
npm install
npm run dev
```

Open the printed **Local** address on your computer. For two phones, connect both to the computer’s Wi-Fi and open the printed **Network** address on phone A. An invite uses the same address as the browser that creates it.

The local server supports the existing two-phone notebook workflow. Local mode uses an isolated, HTTP-only development session; it does not provide email, Google, or account-level authentication. Do not expose the local server as a production service. For real accounts and private hosted groups, configure Supabase below. **Explore demo** opens a separate read-only sample and never reads account data.

Enter your display name and a study-group name, then create the group. Each group starts empty. Add subjects, chapters, topics, notes, and requests as before. Returning members can switch between groups from the navigation.

## Two-phone demo

1. On phone A, create an empty notebook and add a subject, chapter, and topic. Open the topic, choose **Add notes → Gallery**, select two photos, set their numbers to **1** and **3**, and save.
2. Tap **Request page 2**, then **Send request**. Choose **Invite friends** and copy the link or share it through WhatsApp.
3. Open the link on phone B and join with a second name. Open the topic, tap **Add page 2**, choose the photo, and save.
4. Phone A’s overview updates automatically. Open the reader and refresh both phones. Each keeps its membership, and the reader shows pages **1, 2, 3**.

Local mode uses a persistent embedded PostgreSQL database (PGlite), private file bytes, and an HTTP-only development session cookie. It runs the same group, membership, invitation, and file-access rules as hosted mode. Keep the development server running during the demo. Data lives in the ignored `.koottu-data/` directory. The local server checks for changes every two seconds while the app is visible.

## Use hosted Supabase

1. Create a Supabase project. In **Authentication → Providers**, enable **Email** and require email confirmation. Configure a production SMTP provider in **Project Settings → Authentication → SMTP Settings** so verification and recovery emails reach users reliably.
2. In **Authentication → Providers → Google**, enable Google and add the OAuth client ID and secret from Google Cloud Console. In Google Cloud, add the Supabase callback URL shown by the provider (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI.
3. In **Authentication → URL Configuration**, set the Site URL to the deployed Notera origin and add the local development origin and deployed origin to the redirect URL allow list. Notera redirects OAuth and email verification/recovery flows back to the current app origin.
4. Apply the migrations in order in the project’s SQL Editor: [initial schema](./supabase/migrations/001_koottu_notes.sql), [empty groups](./supabase/migrations/002_blank_notebooks.sql), then [accounts, groups, and invitations](./supabase/migrations/003_accounts_and_groups.sql). Existing installations that already applied the first two migrations only need the third.
5. Copy [.env.example](./.env.example) to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the project’s API settings. These are browser-safe values. **Never put a service-role key in a `VITE_` variable or frontend code.**
6. Restart Vite. To deploy, run `npm run build` with those values set and publish `dist/` to an HTTPS static host. Configure the matching deployed origin in Supabase URL Configuration.

Hosted accounts use Supabase Auth for Google OAuth, email/password registration, email verification, password recovery, and persistent sessions. Existing anonymous hosted sessions must be linked to Google or an email/password account before accessing group data; linking keeps their group memberships. The group content remains behind narrow authenticated RPCs; profile rows are self-readable, member payloads omit email addresses, and note/avatar files are stored in private buckets with membership-aware Storage policies. Members can join by an invite code or link. A group owner can create/revoke invites, remove members, rename, or delete the group. Invitations expire after 14 days. The account deletion action transfers owned groups to an existing member, or deletes groups with no remaining members.

The existing notebook/subject/chapter/topic hierarchy and request/upload flows are retained; notebooks are the study-group content container. Existing local development data stays in `.koottu-data/` and is not imported into hosted accounts.

## Checks

```powershell
npm run lint
npm run check
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

The integration tests exercise group membership, invite revocation, owner permissions, account deletion/ownership transfer, private file access, duplicate requests, atomic uploads, retries, and PDF requests. The browser tests use isolated Chromium sessions and a separate local test database.

Before a hosted release, test the following with two separate accounts:

- Register with email/password, confirm the verification email, then sign in and reload to verify session persistence.
- Sign in with Google, sign out, and recover/reset a password from the email link.
- Create a group as account A, generate an invite, join as account B, and verify both can read authorized notes.
- Verify B cannot open A’s group or attachment after being removed, and cannot use a revoked/expired invite. Confirm the same checks with direct RPC and Storage requests.
- Confirm member listings never include email addresses and the demo remains read-only and separate from authenticated data.

`npm run lint` checks the TypeScript/React source with ESLint, `npm run check` runs TypeScript validation, `npm test` runs the PGlite integration suite, and `npm run build` verifies the production bundle.

Images in `public/samples/` are bundled demo material. Student uploads use private storage.

Class 12 suggestions draw on the NCERT textbooks and the CBSE subject syllabi. Topic prompts are short labels for class notes. [NCERT textbooks](https://ncert.nic.in/textbook.php) · [Class XII Chemistry](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Chemistry_SecP2_2026-27.pdf) · [Class XII Mathematics](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Maths_SecP2_2026-27.pdf)
