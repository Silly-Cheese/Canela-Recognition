# Canela Recognition Center — Generations 1–2

Private Leadership evaluation and award management for Canela Creamery. No application email fields, placeholder email addresses, email authentication, email recovery or public registration. Candidates do not need accounts. The Firebase configuration is public client configuration, not an administrative credential.

## Deploy

Install Node.js 22 and Firebase CLI. Google Cloud CLI is not required for initial setup. Enable Blaze billing, initialize Cloud Firestore in production mode, leave Firebase Authentication providers disabled; the app uses its own server-managed sessions and does not need Firebase Authentication.

From PowerShell:

```powershell
git clone https://github.com/Silly-Cheese/Canela-Recognition.git
cd Canela-Recognition
npm.cmd install -g firebase-tools
firebase.cmd login
firebase.cmd use canela-recognition
npm.cmd --prefix functions install
npm.cmd --prefix functions run check
powershell.exe -ExecutionPolicy Bypass -File .\scripts\configure-owner.ps1
firebase.cmd deploy --only firestore:rules,functions --project canela-recognition
```

The configure-owner script hashes the password locally using scrypt and sends only the salted hash to Firebase Secret Manager. On the first successful Executive_Eagle login, the server atomically creates the protected owner and seeds missing award rubrics. Subsequent logins never use the bootstrap secret to reset an existing owner. Do not rerun the script for routine deployments. No custom token signing, IAM role changes or Google Cloud CLI are needed for application login.

On GitHub, go to Settings > Pages. Choose Deploy from a branch, select main and /docs, and save. Only the website files in docs/ will be published. The intended website is https://silly-cheese.github.io/Canela-Recognition/. Sign in as Executive_Eagle with the password chosen during bootstrap. No Firebase Hosting deployment or custom Pages workflow is needed.

Emergency recovery (not initial setup): the original scripts/bootstrap.ps1 -Recover remains available using trusted Application Default Credentials, for example a securely managed Firebase Admin SDK service account credential. Recovery resets only the owner password and invalidates existing owner API access. The initial setup secret cannot recover an existing owner.

## Using the center

1. Create a weekly, monthly or spotlight cycle from Recognition cycles. Cycle dates and mode are manually controlled; individual mode is the default. Individual and discretion modes restrict evaluations to the owner, collaborative allows leadership submissions, and assigned requires a matching assignment for non-owner submissions.
2. Create Leadership or Executive accounts if desired. Privately provide the generated temporary password; it expires in 72 hours. The first password change is mandatory and no usable application session is issued before it succeeds.
3. Open New evaluation, choose a cycle and award, enter a candidate username or select a previous match, complete the rubric and submit or save a draft.
4. The owner can optionally assign evaluations, waive missing assignments, submit replacement evaluations in their own name, evaluate independently, override or exclude submitted evaluations and record a direct winner or unawarded outcome with justification.
5. Results averages submitted, non-excluded reviews. A low score, closed cycle, missing review or no review does not prohibit an owner selection; a reason is required.
6. Recognition Registry records winners and permits revocation, correction and CSV export. To enter historical winners, create a past-dated cycle, then record an outcome.
7. Candidate Directory supports username aliases and profile edits. Merging candidates preserves evaluation and assignment IDs through migration, updates linked award records, and blocks conflicting duplicate reviews.
8. Award rubrics can be edited or deactivated; original submitted rubric snapshots are retained. Spotlights are separate cycles, not automatically awarded.
9. Discord announcements are generated for manual copying; there is no Discord API or bot integration.

## Security and limitations

All Firestore client access is denied. The callable API checks the current account, role, hashed opaque session, session expiry and account version on every authenticated operation. Session tokens are random 256-bit values, stored only as hashes in Firestore, expire in 12 hours and are kept in browser session storage rather than persistent local storage. Logout deletes the server session. Passwords are salted with scrypt and never returned except a newly generated temporary password. Rate limiting is per normalized username and request IP. A password reset or session revocation invalidates old application sessions. Expired session documents can be cleaned up with a Firestore TTL policy on sessions.cleanupAt (optional). Owner and account management uses fixed Leadership and Executive roles; granular custom permissions are not yet provided. Dates do not automatically open or close cycles. Usernames and staff classifications are manually verified and not checked against Discord. This is designed for a small community; the state endpoint reads internal collections, so pagination should be introduced before substantial scale.

Before production use, test owner login, first-login password change, denied access with an expired session, Leadership visibility, evaluation edits, selection overrides, winner history and direct Firestore denial using a staging project. Local tests validate rubric totals and password hashing; they do not substitute for emulator or live integration tests.

## Generation 2 refinements

Botanical spring palette; accessible keyboard-enabled candidate search, prior-award warnings, submit-and-evaluate-next, one-click current weekly (Monday–Sunday) and monthly cycles, registry status filters, duplicate cycle protection and GitHub Pages hosting from main /docs. Cycle closing is manual. The local browser calendar controls the quick-cycle dates. CI checks source syntax and rubric/password tests; Firebase integration tests are still required.

## Login architecture update

Firebase custom authentication tokens have been removed from the live login and API paths. No service-account signing permissions are needed. Existing owner/password and recognition records are retained. If already initialized, do not run configure-owner again; deploy functions and publish the updated GitHub Pages frontend together. Emergency owner recovery remains a separate privileged procedure. The application uses Firestore-backed opaque sessions and direct client access to Firestore remains denied. GitHub Pages repositories share an origin, so use a dedicated custom domain if other projects on the same origin are not trusted.

## Voluntary shift participation

Shifts are optional opportunities for staff and customers to interact with higher-ups and demonstrate commitment. Leadership and the owner can maintain a reusable participant list (staff and non-staff), record a shift, and mark attended, attended part, or did not attend. Unknown participation stays not recorded; there is no requirement to mark everyone. Participation counts include full and partial attendance, exclude cancelled shifts and never calculate a required attendance percentage or impose an absence penalty. Evaluators can view participation during the selected award period as positive supporting evidence, not an automatic rubric deduction. Past records can be corrected; current participants may be added to older records when confirmed. Removing a participant preserves history. Full shift details, notes, editing and CSV exports are limited to Leadership/owner. No Roblox or Discord integration; records are manual. Deploy updated Functions and GitHub Pages to enable this feature.

## Generation 3 — Recognition and engagement

Grouped collapsible navigation, refined botanical styling, dashboard action summaries, global search (Ctrl/Cmd+K), editable award descriptions, commendations, Leadership/owner-only candidate watchlist, candidate timeline, bulk shift participant registration and in-shift quick registration. Evaluation recovery uses sessionStorage scoped to account and evaluation context, and is cleared on logout; Save draft remains the server-side persistence mechanism. Commendations are visible to evaluators as supporting evidence; watchlist notes are executive/owner only. No new external APIs or permissions. Existing records are retained. Deploy Functions and Pages. Live integration testing is required.

### Role hierarchy

System Owner > Leadership > Executive. Stored role names are unchanged; Leadership inherits the higher non-owner permission set (full evaluations and results, candidate directory, shift management, commendation moderation, and watchlist). Executives can submit evaluations as permitted by cycle mode, see their own evaluations and assignments, record and edit their own commendations, and view limited recognition and participation evidence. Owner-only administration and final selections remain protected. Existing accounts retain their named roles and receive the corresponding corrected permissions without recreation. Candidate classifications are independent of portal roles.

## Generation 4 — Intelligence and automation

Owner-configurable weekly and monthly cycle creation is demand-driven: each authenticated state refresh checks the current period in the chosen timezone, creates missing cycles transactionally, and leaves old cycles open for manual closure. Disabled by default; no scheduler or new cloud setup. Leadership/owner analytics, transparent candidate recommendations and milestone confirmations use only recorded evidence. Optional shifts are positive participation; missed shifts are never penalized. Milestone rules support shifts, commendations (optional category), and awards, with immutable thresholds per rule ID and owner revocation. Publication center uses editable templates, manual Discord copy and owner-recorded publication status; award changes invalidate the recorded status. Printable certificates use browser print / Save as PDF. Task center uses actual current records. Executive state reads filter evaluations and assignments by evaluator and skip watchlists/publications/account/audit reads; other collections still load as a whole for the small-community design. Candidate merges with confirmed milestone history are blocked to avoid silently losing records. No background processes, external Discord integration, or Firebase Storage. Existing records and roles preserved. Deploy functions and Pages. Live integration testing remains necessary.

### Cycle deletion

Only the owner may permanently delete a recognition cycle. The confirmation dialog shows counts of all linked evaluations, assignments, award outcomes and publication records; the server checks counts again and atomically deletes them, the cycle, and records an audit entry with the reason. Candidate profiles, shifts, commendations, historical milestone confirmations and external Discord posts remain unchanged. Deletion of a period suppresses automatic generation until an owner manually recreates that period. Deletes with more than 450 linked documents are rejected rather than partially completed.

## Generation 5 — Alliance relations and recognition

Canela Alliance Honors is a separate monthly program with four weighted rubrics seeded on the first authenticated refresh (including existing installations). Organization profiles are distinct from individuals; only active registered alliances established by the period end are eligible, and Blossoming Alliance is limited to 90 days from establishment. Leadership/owner manage profiles, representatives, interaction evidence, joint events, shift visits (optional links to recorded shifts), commendations, watchlist and fixed alliance milestones. Executives can evaluate as permitted by cycle mode; owner makes final selections. Awards reuse cycle, assignment, registry, publication and certificate tools. Monthly creation is optional; no scheduler. Interaction evidence is manually recorded; private relationship notes are restricted to Leadership/owner. No candidate or alliance login, external APIs or new IAM configuration. Deploy Functions and Pages. Live integration tests remain outstanding.

Milestone announcements describe the confirmed milestone requirement using the historical record's metric, target and category. Individual and alliance announcements can be edited before copying; alliance milestone announcements are accessible from the alliance profile. No backend changes are needed.
