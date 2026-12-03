# TallySnap — Google Workspace Marketplace Readiness Checklist

## 1. OAuth Least-Privilege Scopes (`appsscript.json`)
TallySnap intentionally requests only the minimum scopes required for an in-sheet sidebar:
- `https://www.googleapis.com/auth/spreadsheets.currentonly` — Reads only the currently open spreadsheet and writes the new audit tab.
- `https://www.googleapis.com/auth/script.container.ui` — Renders the React sidebar inside Google Sheets.

> **Why this matters**: Using `spreadsheets.currentonly` instead of full `spreadsheets` or `drive` scopes significantly reduces OAuth verification friction and avoids costly CASA Tier 2/3 security assessments unless external backend servers are added.

## 2. Privacy & Data Handling Posture
- **100% Client-Side Deterministic Engine**: All text normalization, fuzzy matching, and tolerance reconciliation run locally inside the sidebar browser context. No spreadsheet data leaves the user's browser.
- **Optional BYOK AI**: If a user opts in with their own Gemini or OpenAI key, the key is stored in `localStorage` and only unique entity/vendor names (never amounts or full rows) are sent directly to the user's chosen provider.

## 3. Deployment via `clasp`
1. Build engine, sidebar, and GAS bundle from the repo root:
   ```bash
   npm run build
   ```
2. Copy `packages/gas/.clasp.json.example` to `packages/gas/.clasp.json` and set your `scriptId`.
3. Push to Apps Script:
   ```bash
   cd packages/gas && npx clasp push
   ```
4. Test inside Google Sheets via **Extensions → TallySnap → Open Reconciler**.

## 4. Marketplace Listing Assets Needed Before Submission
- App Icon: `128x128` PNG & `32x32` PNG
- Store Banner: `220x140` PNG
- Screenshots: 3–5 screenshots (`1280x800` or `640x400`) showing the 4-step sidebar & color-coded audit tab
- Public Privacy Policy URL & Terms of Service URL (hosted on your domain)
- Google Cloud Project OAuth Consent Screen configured with verified domain + test user screencast
