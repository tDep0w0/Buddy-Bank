# Release policy drafts — owner review required

These drafts are a starting point, not a representation of an approved legal
policy. Add the publisher's legal name, contact address, jurisdiction, retention
periods, and public URLs before store submission.

## Privacy notice draft

Buddy-Bank stores account email and profile name, username and optional avatar;
group membership and friend relationships; expense descriptions, amounts,
allocations, payer/member identities and offline settlement records; and receipt
images users choose to upload. The app uses Supabase for authentication, database
and file storage, and OpenRouter plus its configured AI model provider to process
receipt images for item extraction. Receipt images sent for AI processing may be
handled by those providers under their own terms. The publisher must verify
provider retention, training, region and subprocessor terms and disclose the
approved details here before release.

We use this data to operate accounts, shared group ledgers, receipt extraction,
security and support. We do not claim that AI extraction is accurate; users must
review scanned items and allocations. Offline settlement records record a
user-entered report that money changed hands. Buddy-Bank does not transfer money,
verify a bank transaction, or guarantee that a reported payment occurred.

## Account deletion and retention draft

An in-app deletion request must require explicit confirmation and recent
authentication. It must revoke sessions, delete the Supabase Auth identity and
remove personal profile fields and avatar references. Financial rows shared
with other group members (expenses, item allocations, memberships, obligations
and settlement history) must remain intact and display a neutral retired-member
label. Receipts and group media require a documented ownership and retention
rule before deletion; a user's avatar is personal and should be removed.

The implementation is currently blocked on owner/privacy approval of the
retained financial identity and retention period. No deletion button should
claim completion until the migration, retry process and provider/storage cleanup
are deployed and verified. Requests can be directed to: **[owner: provide
support/deletion contact]**.

## Store submission checklist

- [ ] Approve and publish privacy policy, support URL and deletion instructions.
- [ ] Choose legal publisher name, contact, territories and data retention terms.
- [ ] Configure final iOS bundle ID and Android package; create store records.
- [ ] Configure production Supabase URLs, redirect allowlist and verified email
      sender/templates; verify reset and email-confirmation links on devices.
- [ ] Confirm production RLS/grants, private receipt bucket, backup and incident
      response; run migrations only under the approved release procedure.
- [ ] Verify account deletion behavior end-to-end after policy implementation.
- [ ] Disclose AI receipt processing and named providers, and review data-use
      terms and the relevant App Store / Play Console data declarations.
- [ ] Test signup, login, session expiry, password reset, logout, profile edit,
      expense creation and offline-settlement disclaimer on physical devices.
- [ ] Supply screenshots, app icon, store descriptions, age/content ratings and
      reviewer test credentials through the store consoles.
- [ ] Confirm export/deletion handling for backups and AI/storage provider data.
