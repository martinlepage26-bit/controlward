# Build 304, Oracle GAP source draft — Mac acceptance, December 26, 2026 UTC

Build 304 adds an opt-in Oracle Autonomous Database market-gap source beside the default Supabase source, described in [native-crm/oracle/README.md](../../../native-crm/oracle/README.md). No Oracle service, handler URL or token issuer exists, so this acceptance can check the settings surface and its refusals only, not an Oracle import. It uses synthetic data in an isolated release-review workspace; no owner mailbox, connector or notification permission is used.

## Reviewed build

- Source `dbdadc02eac56abbd43335d00049e8ad686b9456`, build 304, stamped `dirty=false`.
- Signed with Developer ID, team `MN5D79D862`, hardened runtime; `codesign --verify --deep --strict` passed on the built app and on the app extracted from the archive. Not notarized.
- Archive `native-crm/release/ControlWard-1.1.1-304-dbdadc0-macOS.zip`, SHA256 `221c53069f6f1b9cf349e9b2146780bdcf04934e869b1e4efc6defe5d8cd2285`.
- Stage 01: `stages/01_suites/output/suites.md` at seal `L2 91bd9b015c4c63b0` (source `cfbc177`). Its 185 sealed inputs are byte-identical at `dbdadc0`; the later commit changed only the changelog, the Swift pin and the stage 02 contract.
- Packaging reran the native suite: 36 test groups, every count complete (including Oracle GAP 4/4, Lead pipeline 94/94, CRM workflow 27/27, WebKit 17 assertions).

## Actual application checks

Run by Martin on December 26, 2026 in review workspace `AC515C47-7259-4A64-96FA-348994F2F832`, opened with `bin/review-controlward` on the app extracted from the archive. Results are what he reported.

1. Launch build 304 from the archive. Result: the launcher's strict signature check passed (valid on disk, satisfies its Designated Requirement) and the app opened in the review workspace.
2. New review workspace: Integrations → Adapter endpoints shows **Market gap source** set to Supabase. Result: it read Supabase. The synthetic URL `https://example.supabase.co` was saved in the Supabase gap field for check 6.
3. Switch to Oracle Autonomous Database: the URL field asks for the full HTTPS handler URL and the retirement warning appears. Result: the field read *Full HTTPS URL of the Oracle GAP v1 handler*, and the Market gap analysis box showed the "A complete Oracle import retires existing market gaps…" warning.
4. Settings: the gap key row reads **Oracle GAP bearer**. Result: the row was there with that label. Review mode does not save keys, so saving a bearer was not tested.
5. With no Oracle URL or bearer saved, Verify and Import gaps refuse and import nothing. Result: the Oracle URL field was empty; Verify failed and said credentials were needed; Import gaps was greyed out, so no import could start.
6. Switch back to Supabase: the earlier Supabase URL is still there. Result: `https://example.supabase.co` was shown again.
7. Quit and reopen: the provider choice and saved URL persist. Result: Oracle was selected, the app quit with ⌘Q and was reopened with the same review ID; Oracle was still selected, and switching to Supabase showed the saved URL.

## Scope

These checks cover the build 304 gap-source settings: the Supabase default, selecting Oracle with its URL prompt and retirement warning, the bearer row label, the refusal with nothing configured, keeping each provider's URL, and persistence across a relaunch in a review workspace. Not claimed: saving a bearer to the Keychain; any Oracle deployment, published ORDS handler, token issuer or real gap import; notarization; outreach, provider activation, production change or revenue.
