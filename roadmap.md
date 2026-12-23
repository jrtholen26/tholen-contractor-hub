# Roadmap

- [x] Authentication, onboarding and route protection (spec of 22 Dec)
- [x] Customer management: list, search, filter, add, edit, detail, deactivate, delete without jobs
- [x] Job management: list with search and filters, create, edit, detail, status changes, notes, activity, assignments
- [x] Scheduling: weekly and daily views, date navigation, employee and unassigned filters, undated jobs, job priority and service address, dashboard links
- [x] Team management and invitations: directory with search and filters, member details, role changes, activate/deactivate, invitations with renew/cancel, acceptance screen
- [x] Field employee phone experience: home screen of assigned jobs (today, next up, earlier, upcoming, no date), phone job screen with call, directions, confirmed status changes and notes, bottom bar with My jobs and Schedule
- [x] Invitation emails: sent through Resend from no-reply@tholensystems.com, with failure reporting and Resend as the retry
- [x] Settings: editable business profile (owners and office managers), personal account details for everyone, change password
- [x] Job Costs phase 1: four cost tables, private receipts storage, access rules, guards and live isolation tests (no screens)
- [x] Job Costs refinements: Voided status, labor entry history, numbered rate corrections, mandatory explanation for manager expenses without a receipt
- [x] Job Costs phase 2: Add Expense on the phone job screen, receipt photos checked and re-encoded on the server (direct uploads closed), My Expenses with fix and resubmit for rejected expenses
- [ ] Job Costs phase 3 (manager review screens, corrections, job cost summary, Add Expense for managers) and phase 4 (labor rates and hours screens) — each waits on the owner's explicit authorization
- [ ] Try Add Expense with a real phone camera on the published site (iPhone and Android) — only the owner can do this, after publishing
- [ ] Real-inbox test of an invitation email, after publishing — waits on the owner reviewing the implementation report; set the server setting `APP_URL` if the published address is not the one requests arrive on
- [ ] Ridgeline demo: create it as a business in the database, set `DEMO_BUSINESS_ID` to it and add the accounts the owner names — waits on the owner naming the accounts (the first must be its owner)
- [x] Email delivery for confirmation and reset emails: the owner has configured Supabase SMTP
- [ ] Re-test real email confirmation and password-reset links end to end once email delivery works
