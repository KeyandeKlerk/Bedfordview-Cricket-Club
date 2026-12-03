# Service level agreement — outline

> **DRAFT OUTLINE — NOT LEGAL ADVICE.** Commercial terms to be set by the operator; requires attorney review.
> Do not commit to targets the platform cannot yet measure (uptime checks are an open P3-7 item).

1. **Availability target** — monthly uptime percentage and how it is measured (external uptime checks: not yet in
   place); exclusions (planned maintenance, upstream Supabase/Vercel incidents, club-caused issues, suspension for
   non-payment).
2. **Maintenance** — staged rollouts (canary clubs first, `fleet-rollout` workflow); notice for planned work.
3. **Support** — channels (operator contact email shown to club admins), hours, response targets by severity.
4. **Incidents** — severity definitions; status communication; post-incident report for major incidents;
   personal-information compromises follow the operator agreement §6.
5. **Backups and recovery** — current state: Supabase's default backups; target RPO/RTO only once P3-8
   (PITR, nightly logical dump, tested restore runbook) is done.
6. **Service credits** — if offered: calculation and claim process.
7. **Review** — periodic review of targets.
