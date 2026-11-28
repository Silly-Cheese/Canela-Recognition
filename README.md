# Canela Recognition Center — Generation 1

Private Leadership evaluation and award management for Canela Creamery. No application email fields, placeholder email addresses, email authentication, email recovery or public registration. Candidates do not need accounts. The Firebase configuration is public client configuration, not an administrative credential.

## Deploy

Install Node.js 22, Firebase CLI and Google Cloud CLI. Enable Blaze billing, initialize Cloud Firestore in production mode, open Firebase Authentication and Get started if prompted. Do not enable any sign-in providers. Firebase custom tokens do not require a sign-in provider toggle.

From PowerShell:

```powershell
git clone https://github.com/Silly-Cheese/Canela-Recognition.git
cd Canela-Recognition
npm install -g firebase-tools
firebase login
firebase use canela-recognition
npm --prefix functions install
npm --prefix functions run check
firebase deploy --only firestore:rules,functions,hosting --project canela-recognition
gcloud auth application-default login
gcloud auth application-default set-quota-project canela-recognition
powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap.ps1
```

The bootstrap is local and privileged; never upload service account credentials or passwords. The Google Cloud account must have permission to administer Firestore. If custom-token signing fails, grant Service Account Token Creator on the actual Functions runtime service account to the runtime service account, not to the public. See https://firebase.google.com/docs/auth/admin/create-custom-tokens#troubleshooting.

Open the Hosting URL displayed by the CLI. Sign in as Executive_Eagle with the password chosen during bootstrap. If GitHub Pages is preferred, configure an Actions workflow to publish only the public directory (not the entire repository); the allowed origin is already configured for silly-cheese.github.io. Firebase Hosting is the simplest supported deployment.

Recovery: run the same bootstrap script with -Recover using administrative Google Cloud credentials; this resets only the owner password and invalidates existing owner API access.

## Using the center

1. Create a weekly, monthly or spotlight cycle from Recognition cycles. Cycle dates and mode are manually controlled; individual mode is the default. Individual and discretion modes restrict evaluations to the owner, collaborative allows leadership submissions, and assigned requires a matching assignment for non-owner submissions.
2. Create Leadership or Executive accounts if desired. Privately provide the generated temporary password; it expires in 72 hours. The first password change is mandatory and no usable Firebase token is issued before it succeeds.
3. Open New evaluation, choose a cycle and award, enter a candidate username or select a previous match, complete the rubric and submit or save a draft.
4. The owner can optionally assign evaluations, waive missing assignments, submit replacement evaluations in their own name, evaluate independently, override or exclude submitted evaluations and record a direct winner or unawarded outcome with justification.
5. Results averages submitted, non-excluded reviews. A low score, closed cycle, missing review or no review does not prohibit an owner selection; a reason is required.
6. Recognition Registry records winners and permits revocation, correction and CSV export. To enter historical winners, create a past-dated cycle, then record an outcome.
7. Candidate Directory supports username aliases and profile edits. Merging candidates preserves evaluation and assignment IDs through migration, updates linked award records, and blocks conflicting duplicate reviews.
8. Award rubrics can be edited or deactivated; original submitted rubric snapshots are retained. Spotlights are separate cycles, not automatically awarded.
9. Discord announcements are generated for manual copying; there is no Discord API or bot integration.

## Security and limitations

All Firestore client access is denied. The callable API checks the current account, role and session version on every authenticated operation. Passwords are salted with scrypt and never returned except a newly generated temporary password. Rate limiting is per normalized username and request IP. A password reset or session revocation invalidates old application sessions; Firebase token refresh itself may remain possible but the API denies access. Owner and account management uses fixed Leadership and Executive roles; granular custom permissions are not yet provided. Dates do not automatically open or close cycles. Usernames and staff classifications are manually verified and not checked against Discord. This is designed for a small community; the state endpoint reads internal collections, so pagination should be introduced before substantial scale.

Before production use, test owner login, first-login password change, denied access with an expired session, Leadership visibility, evaluation edits, selection overrides, winner history and direct Firestore denial using a staging project. Local tests validate rubric totals and password hashing; they do not substitute for emulator or live integration tests.
