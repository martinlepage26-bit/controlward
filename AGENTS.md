# ControlWard

Twenty CRM app plus the native macOS client (`native-crm/`). Setup: `SETUP.md`.

| Task | Go to |
|---|---|
| Test the working tree | [stages/01_suites/CONTEXT.md](stages/01_suites/CONTEXT.md) |
| Accept a build in the app | [stages/02_acceptance/CONTEXT.md](stages/02_acceptance/CONTEXT.md) |
| Seals, drift, search | `_tabularium/` (Tabularium; seals are local and unsigned) |

## ControlWard outbound email

Martin's standing instruction, 2026-11-07: send outreach through **Resend**, from
**ml@pharos-ai.ca**. Use the existing Resend login **martinlepage26@me.com**, team
**martinlepage26**. Its **pharos-ai.ca** domain was verified in the live dashboard
on 2026-11-07 (Toronto). Preserve that existing domain ownership.
Do not use Gmail or another sender as a fallback. If the
Resend connection is unavailable or unverified, retain the unsent draft and
report the connection requirement. This sender preference does not authorize
additional recipients, duplicate messages, campaigns, or automatic follow-ups.
Verify the actual provider result before logging a send; retain the Resend
message ID and distinguish acceptance, delivery, replies, and sales.

## Twenty app work

- Docs links, `yarn twenty dev:add` entity table: [docs/twenty-app-reference.md](docs/twenty-app-reference.md). Read it before adding app entities.
- All generated UUIDs must be valid UUID v4.
- Every view needs an associated navigationMenuItem, or it will not appear in the left sidebar.
- Front components fit their fixed widget height and width without scrolling, unless meant for a canvas tab.

## Current status

[docs/promise-status-20261105.md](docs/promise-status-20261105.md) replaces the status claims in `FINAL-STATUS.md`, `GAP-AUDIT-20261014.md` and `docs/product-promises-gap-20261014.md`; later Mac work is in [docs/fulfillment-progress-20261105.md](docs/fulfillment-progress-20261105.md).

## Shared Skill Discovery

Before task work, check whether the request matches a reusable skill. Use the
current runtime's installed skill root first:

- Claude-compatible hosts: `~/.claude/skills`
- Codex-compatible hosts: `~/.codex/skills`
- Generic local agent hosts: `~/.agents/skills`
- Hermes-compatible hosts: `~/.hermes/skills`

The portable exchange set is `/Users/pharos_ai/Documents/Skills - ALL AGENTS`.
Read its `AGENTS.md` before using it. Files ending in `.skill` are ZIP skill
packages; inspect or extract the archive, then read the contained
`<skill-name>/SKILL.md` and any bundled resources it asks for. Translate tool
names to the current host's available capabilities instead of assuming one
specific agent runtime.

