# Roadmap

- [x] Authentication, onboarding and route protection (spec of 22 Dec)
- [x] Customer management: list, search, filter, add, edit, detail, deactivate, delete without jobs
- [x] Job management: list with search and filters, create, edit, detail, status changes, notes, activity, assignments
- [x] Scheduling: weekly and daily views, date navigation, employee and unassigned filters, undated jobs, job priority and service address, dashboard links
- [x] Team management and invitations: directory with search and filters, member details, role changes, activate/deactivate, invitations with renew/cancel, acceptance screen
- [x] Field employee phone experience: home screen of assigned jobs (today, next up, earlier, upcoming, no date), phone job screen with call, directions, confirmed status changes and notes, bottom bar with My jobs and Schedule
- [ ] Invitation emails: set up an email sender domain, then send the invitation from `invitation-email.server.ts` — waits on the owner setting up the domain
- [ ] Ridgeline demo: create it as a business in the database, set `DEMO_BUSINESS_ID` to it and add the accounts the owner names — waits on the owner naming the accounts (the first must be its owner)
- [ ] Email delivery: confirmation and reset emails need the owner's own email provider configured in Supabase, and the app's addresses added to its allowed redirect URLs — waits on the owner
- [ ] Re-test real email confirmation and password-reset links end to end once email delivery works
