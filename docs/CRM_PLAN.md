# RealTrainer Lead CRM - implementation plan

Status: PLAN ONLY (2026-12-22). Nothing built, nothing applied to the database.
Source: the owner's specification "Premium Lead CRM & Sales Command Center" (23 sections). The reference picture it mentions has not been received.

## 1. What already exists and will be reused

| Need | Existing piece |
|---|---|
| Login, employees, branch, department, designation | LMS tables and `AuthContext` (no second login) |
| Team Leader hierarchy | `employees.reporting_manager` (set on the Employees screen) |
| Company isolation | `current_employee_company_id()`, `current_employee_is_company_admin()` |
| Platform owner | `current_company_is_platform_operator()` |
| Premium on/off per company | `app_modules` / `company_modules` (new key `crm`, add-on, off by default) |
| Audit trail | `audit_events` + `audit_row_change()` trigger (append-only) |
| Excel/CSV read and write, PDF | `read-excel-file`, `write-excel-file`, `jspdf` |
| Drag and drop (Kanban) | `@dnd-kit` |
| In-app notifications, scheduled jobs | notification tables, `pg_cron` |
| Backups | company backup picks up new tables automatically (verify in phase 1) |

### Calling App
A premium "Calling App" already exists: contacts, upload lists, dispositions, call logs, prospects, handoff, breaks, distribution, its own login.
Recommendation: build the CRM as a separate module and leave the Calling App untouched. Add "Send to CRM" (copy a prospect into a lead) in phase 2.
Alternative: grow the Calling App into the CRM. Not recommended: it has its own identity tables and live users.

## 2. Roles

| Ability | Platform owner | Company admin | Team leader | Sales employee |
|---|---|---|---|---|
| Switch CRM on/off for a company | yes | no | no | no |
| See leads | all companies | own company | own + team | own only |
| Import leads | yes | yes | no | no |
| Assign / reassign | yes | yes | team, if allowed | no |
| Change stage, add activity, notes | yes | yes | yes | own leads |
| Request Closed Lost | - | - | yes | own leads |
| Approve Closed Lost | yes | yes | team, never own request | no |
| Delete a lead | no hard delete (archive, audited) | archive | no | no |
| Stages, sources, scoring, automation, integrations | yes | company settings | no | no |

Team leader = anyone who has direct reports and CRM access.

## 3. Database (all tables carry `company_id`, RLS on, no DELETE policies)

- `crm_members` - who can use the CRM and as what (admin / team_leader / employee)
- `crm_stages`, `crm_options` (sources, lost reasons, project/property types), `crm_settings` (SLA, scoring weights) - editable per company, nothing hard-coded
- `crm_leads` - profile, qualification, owner, team leader, stage, score
- `crm_lead_history` - assignments and stage changes, insert-only
- `crm_activities` - calls (with duration, outcome, recording link), messages, emails, discussions, feedback
- `crm_appointments` - F2F, VC, site visit, revisit (one table with a `kind`, instead of three near-identical ones)
- `crm_notes`, `crm_documents` (private storage bucket)
- `crm_tasks` (includes reminder time)
- `crm_lost_requests` - request, TL remarks, decision; decided rows cannot change
- `crm_import_batches`, `crm_import_rows` (every failed or duplicate row is kept)
- `crm_automation_rules`, `crm_integrations` (secrets only in Edge Function secrets, never in a browser-readable column)

Ownership, stage, assignment and approval change only through checked database functions, so an employee cannot alter them by calling the API directly.

## 4. Phases (each one is tested in the lab and shown before the next)

1. **Foundation** - module switch, roles, security, lead add/edit, Excel/CSV import with preview and duplicate check, assign/reassign, My Leads / All Leads, lead page with notes and history, Call and WhatsApp buttons (`tel:` / `wa.me`, free, no setup).
2. **Pipeline and activities** - Kanban board, activity timeline, follow-ups, meetings, VC, site visits, revisits, tasks, in-app reminders.
3. **Control** - Closed Lost approval, team leader screens, notifications, automation rules, lead score.
4. **Dashboard and reports** - KPI cards, charts, clickable drill-down, role-based filters, Excel/CSV/PDF export, light/dark.
5. **Integrations** - WhatsApp Cloud API, telephony, Google Calendar, email reminders, website form and Facebook/Google lead webhooks. Shown as "Not Connected" until real credentials are added.

## 5. Needed from the owner before phase 5

- WhatsApp Business Platform: Meta business verification, a number, approved templates (Meta charges per message)
- A telephony provider account (paid, KYC)
- Google Cloud OAuth client; Google reviews calendar access before public use
- A verified email sending domain
- Facebook app review for Lead Ads

Accounts and payments are done by the owner.

## 6. Points to keep in mind

- The platform owner can see every company's customer phone numbers, as specified. Companies should be told this in the terms they accept.
- Documents and recordings use storage; check the plan limit before companies upload heavily.
- Every phase ships behind the module switch, so companies without CRM see no change.
