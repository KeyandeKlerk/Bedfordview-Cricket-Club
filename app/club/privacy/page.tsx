import type { Metadata } from 'next'
import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { getWords } from '@/lib/wording-server'
import Icon from '@/components/ui/Icon'

export const metadata: Metadata = { title: 'Privacy notice', description: 'How your personal information is collected, used and protected.' }

const JUNIOR_COPY: Record<string, string> = {
  full: 'by their full name, including in the player lists of their team and league',
  first_name_initial: 'by first name and surname initial only, and not in player lists of their team or league',
  hidden: 'only as “Junior player”, without a name, profile or statistics',
}

/**
 * The club's POPIA privacy notice (P4-2), filled in from club settings. Members accept PRIVACY_NOTICE_VERSION; bump
 * it in lib/privacy.ts whenever this text changes. Wording follows docs/legal/privacy-notice.md and needs attorney
 * review per club before launch.
 */
export default async function PrivacyNoticePage() {
  const w = await getWords()
  const settings = await getClubSettings(await createServerDb()).catch(() => null)
  const club = settings?.name ?? `The ${w.org}`
  const contact = settings?.contact_email
  const juniors = JUNIOR_COPY[settings?.junior_display ?? 'first_name_initial'] ?? JUNIOR_COPY.first_name_initial

  return (
    <div className="page">
    <div className="container" style={{ maxWidth: 760, paddingBottom: 60, lineHeight: 1.7 }}>
      <style>{`
        .pn h1 { font-family: var(--font-display); font-size: clamp(26px, 4vw, 34px); font-weight: 800; margin-bottom: 4px; }
        .pn h2 { font-family: var(--font-display); font-size: 18px; font-weight: 700; margin: 28px 0 8px; }
        .pn p, .pn li { color: var(--text); font-size: 15px; }
        .pn ul { padding-left: 20px; }
        .pn a { color: var(--link); }
        .pn .back { display: inline-flex; align-items: center; gap: 4px; margin-top: 24px; font-size: 15px; font-weight: 600; text-decoration: none; }
        .pn .meta { color: var(--muted); font-size: 13px; }
      `}</style>
      <div className="pn">
        <Link href="/club" className="back"><Icon name="chevron-left" size={16} /> {w.Org}</Link>
        <h1>Privacy notice</h1>
        <p className="meta">{club} · version {PRIVACY_NOTICE_VERSION}</p>

        <h2>1. Who we are</h2>
        <p>
          {club} is the responsible party for the personal information on this website, under the Protection of Personal
          Information Act (POPIA).{' '}
          {contact ? <>Contact our Information Officer at <a href={`mailto:${contact}`}>{contact}</a>{settings?.address ? `, ${settings.address}` : ''}.</> : <>Contact us through the <Link href="/club/contact">contact page</Link>.</>}
        </p>

        <h2>2. What we collect</h2>
        <ul>
          <li>Your account: email address and password (stored only as a secure hash).</li>
          <li>{w.Person} profile: name, playing details, and whether you are a junior.</li>
          <li>Private details you give us: phone, contact email, date of birth, emergency contact and medical notes.</li>
          <li>For juniors: the parent or guardian who manages them.</li>
          <li>{w.Org} activity: availability, team selection, match records and statistics.</li>
          <li>Memberships and shop orders, including delivery details.</li>
          <li>Messages you send through the contact form.</li>
        </ul>

        <h2>3. Why we use it</h2>
        <p>
          To run the {w.org}: picking teams, scoring matches, publishing results and statistics, and telling you about
          fixtures, selection and orders (in the app and by email). To manage memberships and orders. To keep {w.people} safe
          (emergency contacts and medical notes). With your consent only: publishing photos, and sending {w.org} news.
        </p>

        <h2>4. Children</h2>
        <p>
          A parent or guardian adds and manages a junior and gives consent for them. On public pages juniors appear {juniors}.
          Their private details are never public.
        </p>

        <h2>5. Who sees it</h2>
        <p>
          Public: {w.person} names, match records and statistics (juniors as above). Private details: the {w.person}, their
          parents or guardians, coaches and {w.org} admins. Our service provider hosts the site for us under contract and
          may use sub-processors for hosting, email delivery and error monitoring. We do not sell personal information.
        </p>

        <h2>6. Where it is stored</h2>
        <p>
          With our hosting providers, which may be outside South Africa; they are bound by agreements that protect your
          information to a standard comparable to POPIA.
        </p>

        <h2>7. How long we keep it</h2>
        <p>
          {w.type === 'school' ? 'While you are at the school.' : 'While you are a member.'} Match records and statistics are kept as the {w.org}&apos;s sporting history. Order and
          payment records are kept for 7 years (tax and accounting law). Our change log is kept for 2 years, or 7 for
          orders. When you delete your account, personal details are removed or anonymised except where the law
          requires us to keep them.
        </p>

        <h2>8. Your rights</h2>
        <p>
          You may see, correct or delete your information, object to its use, and withdraw consent at any time. Signed-in
          members do this on <Link href="/dashboard/privacy">Privacy &amp; your data</Link> (consents, download, delete);
          otherwise contact us. You may also complain to the Information Regulator (inforegulator.org.za).
        </p>

        <h2>9. Security</h2>
        <p>
          Access is limited by role, private details are visible only to the people listed above, connections are
          encrypted, administrators can be required to use two-factor sign-in, and changes are recorded in an audit log.
        </p>

        <h2>10. Changes to this notice</h2>
        <p>
          When this notice changes its version changes, and members are asked to read and accept the new version when
          they next visit Privacy &amp; your data.
        </p>
      </div>
    </div>
    </div>
  )
}
