# NetSentinel — Vercel static deploy

**Current production:** https://netsentinel-five.vercel.app. This is Vercel project `netsentinel` (`prj_RTPyWCDj4yMEw82KwWNsa3oQPIYd`) on team `creigterrence-8552s-projects` (there is no Creignificent team on Vercel). The first deploy was `dpl_B1eNBvTJmbVBXBvaC2ATULA8FWny` on 2026-11-29, approved by Terrence. It was deployed from files through the Vercel API with no Git connection, so GitHub pushes do not auto-deploy. Deployment-specific `*.vercel.app` URLs sit behind Vercel Authentication; the production domain is public.

Every future deploy needs Terrence's approval.

## What gets deployed
These are static files only, with no build step, no serverless functions and no environment variables. `.vercelignore` limits the upload to:
`index.html`, `landing.html`, `setup.html`, `dashboard.html`, `assets/`, `helper/netsentinel_scan.py`, and `vercel.json`.
Tests, docs and fixtures stay in the GitHub repo for auditing.

`vercel.json` adds these security headers to every response: CSP `connect-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, a Permissions-Policy that allows only `bluetooth=(self)`, and HSTS. The scanner is served as a plain-text download.

**The hosted page can't talk to anything, including the user's computer.** The hosted dashboard works exactly like the local file. The user still runs the scanner on their own computer and loads the JSON file into the page, where it is read in the browser. A bonus of the hosted HTTPS page is that Web Bluetooth works reliably there.

## Option A: Vercel CLI
```bash
cd netsentinel                     # a fresh clone of Creignificent/netsentinel
npx vercel@latest login            # sign in to the Vercel account that owns the Creignificent team
npx vercel@latest link             # choose the Creignificent scope -> "Link to a new project" -> name: netsentinel
                                   #   Framework: Other · Build command: (none) · Output directory: (default, repo root)
npx vercel@latest deploy           # PREVIEW deploy -> prints a preview URL
```
Check the preview before promoting it:
```bash
curl -sI https://<preview-url>/dashboard.html | grep -iE 'content-security-policy|x-frame-options|referrer-policy|permissions-policy'
curl -sI https://<preview-url>/helper/netsentinel_scan.py | grep -iE 'content-type|content-disposition'
curl -s  -o /dev/null -w '%{http_code}\n' https://<preview-url>/tests/audit.py   # expect 404 (not shipped)
```
Then open the preview in Chrome, go through landing → setup → dashboard, and repeat Check 2 (Network tab) from `docs/VERIFY_WALKTHROUGH.md`.
```bash
npx vercel@latest deploy --prod    # PRODUCTION, only after the preview is verified and approved
```

## Option B: Vercel dashboard (Git import)
1. Vercel → **Add New… → Project** → import `Creignificent/netsentinel`.
2. Framework preset: **Other**. Build command: leave empty. Output directory: leave default (root). Environment variables: none.
3. Deploy. Every push to `main` then auto-deploys, so leave Git auto-deploy off (Project → Settings → Git) if you want each deploy to stay manual.

## Optional custom domain
After production deploy: Project → Settings → Domains → add a domain such as `netsentinel.creignificent.com`, then add the DNS record Vercel shows. This needs separate approval.

## Rollback
Vercel → Project → Deployments → pick the previous deployment → **Promote to Production**, or run `npx vercel@latest rollback`.
