# Rules for every Claude session in this project (SK Training Suite / RealTrainer)

The owner (Inder K. Bhatnagar) is not technical. Talk to him in simple Hinglish, short, step by step.
**Everything shown on screen (buttons, messages, labels) must be in English.**

## Where this work may be done
Only in a **local** session of the Claude desktop app (Code tab, folder `C:\Users\Lenovo\sk-training-suite`, running on the owner's own Windows computer). Only there can you start the Docker lab, read the memory folder and click through screens. If your shell is a remote/Linux sandbox (no access to Docker `sk-lab` or `C:\Users\Lenovo\.claude\...`), **stop and tell the owner to continue in the Code tab** - do not code, deploy or "test" from there. (In Dec 2026 such a chat deployed straight to Cloudflare and applied live migrations without a lab test.)

## Before you start
1. Run `git status` and `git log -5`. If there are uncommitted changes you did not make, **do not touch them and do not build on top of them silently** - tell the owner what they are first.
2. Read the memory index (`MEMORY.md` in the Claude memory folder for this project) - it lists what is live and the gotchas.

## Never do without the owner saying so in chat
- `git push` (always ask; the owner says "push kar do").
- Applying a migration to the live database (`supabase db query --linked`). Ask first. After applying, run `supabase migration repair --status applied <version> --linked`.
- Deploying directly to Cloudflare (`deploy.bat`, `wrangler deploy`). The live site must always equal what is in git. Deploy = push to `main` only.
- Changing `vite.config.ts` (service worker / caching), `wrangler.jsonc`, `worker/index.ts`, `public/_headers`. These change how fast the live site loads for everyone. If you must, say what you expect to change in speed and measure before and after.
- Deleting or overwriting data, restoring backups, changing company/owner rights.

## Every change
- It must not break neighbouring features. Check the screens next to the one you touched (see memory "No Collateral Breakage Rule").
- Phones first: test at 375 / 768 / 1100 px wide.
- No hard-coded content: values come from data/settings (this is a multi-company SaaS). Optional uuid/date fields: send `null`, never `''`.
- Checks before you say "done" (real typecheck is `tsc -b`, not `tsc --noEmit`):
  ```
  export NODE_OPTIONS=--max-old-space-size=4096
  npx tsc -b && npx vitest run && npx vite build
  ```
  If `tsc -b` dies with no text, free RAM (stop Docker/lab) and retry.
- **Use Docker. Always test in the local lab** (a Docker copy of the app + database at `C:\Users\Lenovo\sk-lab`; start Docker Desktop, then `npx supabase start --workdir . -x studio,imgproxy,mailpit,postgres-meta,logflare,vector,supavisor` inside sk-lab, and `preview_start {name:"lab"}`, port 5200; see memory "Local Test Lab"). Click through the changed screens and their neighbours in the browser pane. **Danger: `npm run dev` / `npm run preview` (launch names `dev`, `preview`) read `.env`, which points at the LIVE database - anything you click there changes real company data. Do not use them to test.** Never test on the live site or the live database, and never tell the owner it works if you only read the code or only ran unit tests.
  Docker uses a lot of RAM: stop the lab (`npx supabase stop --workdir .`) before running `tsc -b` / `vite build`, then start it again.

## Finishing a session
- Commit finished, checked work with a clear message (what the owner will notice). Do not leave finished work uncommitted. Do not commit `.claude/launch.json`, `.env`, tokens, `.cloudflare-deploy.env`.
- Any new migration file: also add its rollback in `supabase/migrations/rollbacks/`, and tell the owner it is not applied live yet.
- Update memory (one file per feature + one line in `MEMORY.md`): what is live, commit id, migration status.
- End with a short report: what changed, what was tested, what is NOT tested, what needs the owner's yes (push / migration).
- If another session is also working in this folder, say so and keep to your own files.
