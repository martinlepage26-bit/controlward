# KAIROS context in Discovery

Discovery keeps broad prospect coverage in ControlWard's map search, agent-supplied
websites and own-site research. KAIROS adds account context and recorded enquiries.
It does not turn a content impression into a buying signal.

In **Pipeline → Find prospects**, use **Refresh KAIROS context** with an existing
customer-account API connection. This reads `/v1/strategy`, `/v1/inbox` and
`/v1/insights`. The audience/positioning brief can be copied for a search. Content
topics and aggregate performance support further experiments. Inbox platform
pauses are shown explicitly: an empty paused inbox means unavailable evidence,
not zero interest. Browser operator sign-in is separate from the native API key.

All three reads and imported enquiries commit as one local transaction. A failed
read or save retains the preceding snapshot. A connection change or workspace
restore during a refresh rejects that response. The existing inbox-only import
continues to work without requiring the new context routes.

The business list groups duplicate findings only after own-site research, using
normalized host and organisation identity. Unresearched inputs and shared platform
roots retain separate source identities. Original source aliases are retained.
Only an evidenced business website can receive a confirmed enquiry link.

**Review enquiry links** shows incoming text, channel and source time. A domain or
website-published mailbox in that text can suggest a business. Similar names and
handles alone cannot. A suggestion requires confirmation; a manual association
requires an explanation. The saved link retains that reason, incoming excerpt,
source time and business source. An explicit unlink survives merging older
research. CRM identities, contacts, sent history and unsent drafts are retained.

Each business has three independent assessments:

- **Fit:** set automatically from AI signals (Martin, 2026-12-26). A business
  fits when its own website shows any of: a sentence saying it uses AI; an AI
  chatbot (Chatbase, Botpress, Voiceflow, Copilot Studio, Dialogflow and
  others); a chat platform that offers AI replies (Intercom, Zendesk, Tidio,
  tawk.to and others; whether the AI is on is unknown); an AI-based tool (Dext,
  Naborly, AppFolio, Manatal, HireVue, DeepL and others); a privacy notice
  disclosing AI or automated decisions; a job posting mentioning AI; an
  AI-based service (machine-translation post-editing, a chatbot); or its own
  writing about AI. Each signal keeps its sentence, link or widget source and
  page; widget sources are recorded, never fetched. Negated sentences,
  conditional privacy promises, first names such as Claude and "adjointe
  virtuelle" do not count. Social-media pages are not read. Complete research
  with no signal is outside the offer. Fit stays unknown, with the reason and
  the action that settles it, when the website is not researched yet, research
  stopped early, it was researched before AI signals (version below 6), or the
  pages could not be confirmed as the business's own. A line above the list
  counts fits, outside and each unknown reason. Research queued websites
  researches again anything not finished by the current version, and its time
  limit is 75 seconds per website (at least three minutes), because own-site
  fetches wait 10 seconds between requests. Only a sentence saying the business uses
  AI can be quoted in a Quick Scan draft. An explained owner
  review replaces the automatic decision, and saving Fit unknown hands it back.
  A changed KAIROS strategy invalidates the review, and the automatic decision
  returns until the business is reviewed again.
- **Interest:** confirmed, source-backed incoming enquiries. Open enquiries with
  recorded text, a matching source date within 30 days, and current lead
  classification in the inbox snapshot receive current attention. Ignored or
  reclassified entries stay historical. Absence from the bounded inbox window
  preserves records and means unknown current classification, not retraction.
  Closed, older, undated or incomplete records remain historical/unknown.
- **Contactability:** contact routes supported by the checked business website.
  Publication does not establish deliverability or ownership of a personal inbox.

Attention order favors recent open enquiries, then fit and supported
contact routes; outside-offer businesses come last. There is no blended buyer
score. Likes, impressions and content scores never change individual interest.

Context, reviews, link evidence and source aliases are part of private local
backup/recovery. Fields added in this feature are optional for older workspaces.
The refresh sends no replies, publishes nothing, changes no provider permissions
and makes no LLM request. KAIROS retains its existing Gemini and approval policy.

Fresh collection is a separate KAIROS concern. Its current configuration pauses
six platforms. Fresh collection needs separate KAIROS capability and access
restoration. This feature displays those limits. Collector restoration,
activation and production flag changes remain outside this change.

Validation entry point: `bin/test-native-app --discovery-intelligence`. Full native
tests include the same suite. `bin/test-connected-kairos` additionally runs the
actual pinned KAIROS Worker with disposable local D1; it verifies23 assertions
over11GETs, including strategy, inbox availability and aggregate insights.

Pre-release checks on 7 November: all nine Discovery intelligence cases and the
complete native runner passed. A running acceptance-only Mac preview verified
two synthetic enquiries, three raw findings grouped into two businesses,
confirmed and explained manual links, independent fit, visible source evidence,
unlink and exact workspace bytes through restart. Original synthetic CRM leads
remained exact. This is synthetic preview evidence; packaged-release and live
nonempty account acceptance are separate gates.

Build233 is now installed. CI42367675415 and packaging42367675483 passed all
jobs/steps. Its clean stamp6b1c794 is GitHub's review merge; the entire tree
equals feature797813f and merged PR45bb389c3. Archive SHA256:
`473d2cf37bc08f25e357bfec2a79cee2617f7717beee6a7703a41c201fdb97ca`.
Strict signing and installed executable equality pass; the package is ad-hoc
signed, not notarized. The actual packaged/installed review saves a source-backed
association and explained fit, exposes the saved evidence and retains exact
workspace bytes through native Quit/reopen. Both fixture leads and all16 fresh
normal-owner files remain exact through that isolated update/review. Build228
is retained for rollback. The regular app's fresh live context check remains
pending local macOS access handling; nonempty live mapping and fresh collection
remain external acceptance gaps. The complete product objective remains open.
