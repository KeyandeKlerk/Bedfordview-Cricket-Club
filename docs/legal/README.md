# Legal templates — outlines only

> **DRAFT OUTLINES — NOT LEGAL ADVICE.** These files list what each document needs to cover and record facts
> about how the platform processes personal information, so a qualified South African attorney can draft the real
> documents. Nothing here may be sent to a club, member or regulator before that review.

| File | Between | Purpose |
|------|---------|---------|
| [operator-agreement.md](operator-agreement.md) | Operator (platform provider) ↔ club | POPIA s20–21 operator contract: the club is the responsible party, the operator processes on its behalf |
| [terms-of-service.md](terms-of-service.md) | Operator ↔ club | Commercial terms: plan, fees, trial, suspension, termination, liability |
| [privacy-notice.md](privacy-notice.md) | Club ↔ members, guardians, visitors | The club's POPIA s18 notice for the club website (consent kind `privacy_notice`) |
| [sla.md](sla.md) | Operator ↔ club | Service levels: availability, support, backups, incident response |

## Facts the drafts rely on (keep in sync with the code)

- **Roles under POPIA:** each club is the *responsible party* for its members' information; the operator is an
  *operator* (s1). Supabase (database, auth, storage) and Vercel (hosting) are sub-operators; Sentry (error
  tracking, optional, PII scrubbed) likewise when enabled. Each club has its own Supabase project and Vercel
  project — no club's data shares a database with another's.
- **Personal information held** (`supabase/migrations/…_people.sql`, `…_commerce.sql`, `…_content_comms.sql`):
  login email and password hash (Supabase Auth); player name, jersey number, junior flag (public identity, shown on
  the site subject to `club_settings.junior_display`); private details — email, phone, date of birth, emergency
  contact, **medical notes** (special personal information, s26) — readable only by the player, their guardians,
  coaches and admins; guardian ↔ child links; consents (`privacy_notice`, `guardian_consent`, `photo`,
  `marketing`, versioned, withdrawable); availability responses, selections, match data; orders (name, email,
  phone, items) and memberships; contact-form enquiries; in-app notifications.
- **Children** (s34–35): juniors are added by a guardian (`add_dependant`) and stay inactive until a coach/admin
  approves; public pages show juniors as first name + initial by default, or hide them. Guardian consent is recorded.
- **Audit log:** append-only, records who changed what; retained 7 years for commerce records and 2 years otherwise
  (club-configurable upwards, floors enforced), then deleted by a scheduled job. Erasure pseudonymises the subject in
  the audit log (`audit.pseudonymise_subject`); free-text fields are not redacted (open P4 item).
- **Security measures** (s19): row-level security on every table; role capabilities checked server-side; optional
  admin TOTP MFA; per-request nonce CSP and security headers; rate limits on anonymous endpoints; service-role key
  server-side only (CI checks the client bundle).
- **Not yet built** (do not promise in the drafts until done): outbound email delivery (P4), self-service data
  export/erasure (P4), point-in-time recovery and tested restore runbook (P3-8).
