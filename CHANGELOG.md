# Changelog

All notable changes to this application are documented in this file.

## Unreleased

- Fit unknown now says why and what settles it: not researched yet, research stopped early, researched before AI
  signals, or website not confirmed. A line above the Find prospects list counts fits, outside and each reason.
  Research queued websites now researches again results from an earlier version (it skipped them before), and its
  time limit is 75 seconds per website, at least three minutes, instead of three minutes for any number: own-site
  fetches wait 10 seconds between requests, so a five-website run was cut off after about four. The progress line
  says how many queued websites are left.
- Find prospects decides offer fit itself, from AI signals on the business's own website: a sentence saying it
  uses AI, an AI chatbot, a chat platform that offers AI replies, an AI-based tool, a privacy notice disclosing AI
  or automated decisions, a job posting mentioning AI, an AI-based service, or its own writing about AI. Fits the
  offer lists the signals with their source; complete research with none is Outside the offer; incomplete or
  earlier-version research stays Fit unknown. Website research now also checks privacy, careers and blog pages
  and records the widgets a page loads (never fetched); research version 6, so earlier results need a recheck.
  Quick Scan drafts still quote only an own AI-use sentence. Your fit review replaces the automatic
  decision, and saving Fit unknown hands it back. The website queue box is taller, and results keep a usable
  height.
- Prospect search covers three more target segments, confirmed by Martin on 2026-12-26: recruitment and
  staffing agencies (`office=employment_agency`), property and condominium managers
  (`office=property_management`), and accounting and bookkeeping firms (`office=accountant`,
  `office=tax_advisor`). They follow the clinic and trades rules: same-day site evidence, contacts from the
  business's own site only. Config-only change (`icp.json`, `icp.confirmed.json`).
- Market gaps can come from an Oracle Autonomous Database instead of Supabase (opt-in, draft): choose it in
  Integration Center, save the handler URL and a short-lived read bearer in Settings. Supabase stays the
  default; no Oracle service is configured. See `native-crm/oracle/README.md`.
- Testing and acceptance follow two stage contracts: `stages/01_suites` (`bin/run-acceptance-suites` runs the
  offline CI suites, writes a pass/fail record and seals it locally with Tabularium) and `stages/02_acceptance`
  (in-app check of a packaged build, signed off by Martin). The 2026-10-14 ContextWard reports moved to
  `_archive/`.
- Native builds pin Swift 6.4 (`native-crm/.swift-version`), the toolchain the full native suite passed on.
- Startup and automatic refreshes refuse interactive credential prompts and show
  Access needed when availability is unknown. Explicit Verify/Check access keeps
  normal owner authentication; saved sign-ins and Auto-Pilot preferences remain.
- Discovery can use KAIROS audience, positioning, inbound enquiries and aggregate
  content results. It keeps fit, recorded interest and website-supported contact
  routes separate, requires review for enquiry links and retains source reasons.
  Paused collectors remain visible; content metrics never imply buyer intent.
- Lead to follow-up: Ready prospects can be added to Pipeline with their evidence; the lead editor shows
  source, evidence and an itemised completeness score that is not buying intent; **Review conversion…**
  previews and then creates linked company, contact, opportunity and follow-up task records; the local
  draft states only recorded facts. Pipeline totals no longer count a converted lead twice. An unlinked
  lead no longer lists every unlinked note, task and audit. `bin/test-crm-core` runs these checks on
  macOS or Linux.
- A lead's follow-up task and its next follow-up date stay in step, and a won or lost deal closes the task
  and cancels its reminder. Apple Intelligence drafts are limited to recorded facts and checked before they
  are shown. A hand-entered lead is no longer thanked for getting in touch.
- Fixed a broken `Integrations.swift` (truncated `TwentyObject`) and the `bin/test-workspace-modules` source
  list; `bin/check-native-source-lists` guards both test scripts' lists.
- Every app build is traceable: the bundle's `CFBundleVersion` is stamped
  automatically (base 103 + commits since 001c7cd), and `ControlWardGitCommit` /
  `ControlWardGitDirty` record the source commit. About ControlWard shows
  version, build and short SHA. See docs/build-traceability.md.
- Self-hosted CI now waits for a GitHub-hosted secrets preflight. The guard
  rejects whole-context, wildcard and mixed-case secret access, allowing only
  explicit `secrets.GITHUB_TOKEN` references.
- Kairos answered-only updates now mark new leads as contacted even when the
  inbound message timestamp is unchanged; local workflow states are preserved.
- Windows-1252 imports accept every defined C1 character, including Š, š, Ž,
  ž and Ÿ. Undefined bytes remain rejected; use UTF-8 for legacy files whose
  encoding is ambiguous.
- Fixed CSV import for Excel and Windows exports: CRLF and CR line endings now
  split rows instead of collapsing the file into one row.
- CSV import detects semicolon (French-locale Excel) and tab delimiters, and
  honours an Excel `sep=` first line.
- CSV import accepts UTF-16 (with or without a byte-order mark) and
  Windows-1252 files and drops a leading byte-order mark, which previously
  broke Lantern header matching. Likely mixed/corrupt UTF-8 and files with
  undefined Windows-1252 bytes are rejected instead of importing garbled accents.
- Delimiter detection samples the first rows and ignores leading blank lines.
- Quote amounts parse English and French formats (`$2,500.00`, `2 500,00 $`).
  A lone `.` is always a decimal point; a lone `,` groups thousands only in
  the `2,500` shape.
- French lead headers (`Nom`, `Prénom`, `Courriel`, `Soumission`, …) map
  without regard to accents; `Prénom` + `Nom` combine into the full name.
- Imports that find nothing now say so instead of failing silently.

## 0.1.0 - 2026-09-26

- Shipped the native Contextward macOS workspace (Developer ID signed when a
  signing identity is available, ad-hoc otherwise).
- Added guarded PHAROS and Twenty connectors with Keychain-backed credentials.
- Added the PHAROS lead inbox with pagination, acknowledgement, retractions,
  persisted cursors, and automatic polling.
- Added read-only Gap Analysis ingestion with keyset pagination, retirement,
  and reactivation.
- Added preview-bound Twenty pushes and corrupt-workspace write protection.
- Added the Cloudflare Worker/D1 backend, retention cron, production validation,
  and reproducible native release packaging.

## 0.1.0

- Initial application scaffolded with [`create-twenty-app`](https://www.npmjs.com/package/create-twenty-app)
