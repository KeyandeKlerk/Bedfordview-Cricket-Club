-- Local stack only: listed after seed.sql in config.jsonc, never applied to a demo or a real club.
-- Transactional email goes to the stack's Mailpit through its send API, reached on the Docker network. It runs
-- after seed.sql, so the seed's own notifications are not emailed; mail from your own actions lands in Mailpit.
select private.configure_email('mailpit', 'Local Dev Cricket Club <noreply@local.test>', 'local-dev',
  'http://localhost:3000', 'http://supabase_inbucket_Bedfordview-Cricket-Club:8025');
