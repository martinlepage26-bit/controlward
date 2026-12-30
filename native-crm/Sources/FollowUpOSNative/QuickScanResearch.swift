import Foundation

/// A public claim of actual AI use, rather than a keyword, privacy notice or online booking button.
/// Matching is local. Page text is data and never supplies instructions to an agent.
enum AIUseEvidence {
    static func find(in pages: [SiteExtractor.Page], organisation: String) -> [FactEvidence] {
        let tools = #"(?:AI|IA|ChatGPT|Copilot|Claude|Gemini|Midjourney|DALL[·-]?E|artificial intelligence|intelligence artificielle|generative AI|IA g[ée]n[ée]rative|AI[- ]powered|aliment[ée]e? par l.intelligence artificielle)"#
        let subject = #"(?:we|our team|our agency|our company|nous|notre [ée]quipe|notre agence|notre entreprise|"# + NSRegularExpression.escapedPattern(for: organisation) + ")"
        let action = #"(?:use|uses|utili[sz]e|utili[sz]es|utilisons|utilise|employons|employe|integrate|integrates|int[ée]grons|int[èe]gre|leverage|leverages|avons int[ée]gr[ée]|have (?:adopted|integrated|implemented)|avons adopt[ée]|d[ée]ployons|utilise r[ée]guli[èe]rement)"#
        let pattern = #"(?i)\b"# + subject + #"\s+(?:(?:also|now|already|actively|[ée]galement|d[ée]j[àa])\s+)?"# + action + #"\b[^.!?;\n]{0,100}?\b"# + tools + #"\b"#
        let negative = #"(?i)\b(?:not|never|no longer|without|don't|doesn't|cannot|can't|ne|pas|jamais|aucun|sans|pourrions|pourrait|would|could|might|may)\b|n[’'](?:utilis|int[èe]gr)|cess[ée]"#
        var seen = Set<String>()
        return pages.flatMap { page -> [FactEvidence] in
            // Headings, body paragraphs and list items retain sentence boundaries in SiteExtractor.
            page.claimText.components(separatedBy: .newlines).filter {
                !$0.contains("?") && $0.range(of: #"(?i)^\s*(?:if|when|whether|do|does|should|could|would|can|si|est-ce|pourquoi|comment)\b"#, options: .regularExpression) == nil
            }.flatMap { line in
                line.components(separatedBy: CharacterSet(charactersIn: ".!?;"))
            }.compactMap { raw -> FactEvidence? in
                let sentence = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                guard sentence.count <= 600,
                      let claim = sentence.range(of: pattern, options: .regularExpression),
                      String(sentence[claim]).range(of: negative, options: .regularExpression) == nil,
                      // Quoted third-party testimony is not an own-business claim.
                      !sentence.contains("“"), !sentence.contains("«"), !sentence.contains("\""),
                      !["our client", "nos clients disent", "notre client", "said ", "says ", "selon "].contains(where: { sentence.lowercased().contains($0) }),
                      page.text.contains(sentence), seen.insert(page.url + "\n" + sentence).inserted else { return nil }
                return FactEvidence(url: page.url, excerpt: sentence)
            }
        }
    }
}

/// A public sign, on the business's own website, that it uses AI or is engaging with it. Each signal keeps the
/// literal sentence, link or widget source it rests on; a widget source is recorded, never fetched.
struct AISignal: Codable, Equatable, Sendable {
    enum Kind: String, Codable, CaseIterable, Sendable {
        case statement, chatbot, aiTool = "ai_tool", privacyDisclosure = "privacy_disclosure", jobRequirement = "job_requirement"
        case aiService = "ai_service", chatPlatform = "chat_platform", aiContent = "ai_content"

        var label: String {
            switch self {
            case .statement: "States that it uses AI"
            case .chatbot: "AI chatbot"
            case .aiTool: "AI-based tool"
            case .privacyDisclosure: "Privacy notice covers AI or automated decisions"
            case .jobRequirement: "Job posting mentions AI"
            case .aiService: "Offers an AI-based service"
            case .chatPlatform: "Chat widget on a platform that offers AI replies (whether they are on is unknown)"
            case .aiContent: "Writes about AI"
            }
        }
    }
    var kind: Kind
    /// The vendor or the matched term, e.g. `Chatbase`, `Dext`, `intelligence artificielle`.
    var detail: String
    var evidence: FactEvidence

    var summary: String {
        evidence.excerpt.hasPrefix("http")
            ? "\(kind.label): \(detail), from \(evidence.excerpt) on \(evidence.url)"
            : "\(kind.label) (\(detail)): « \(evidence.excerpt) » (\(evidence.url))"
    }

    func isEvidenced(in snapshots: [SiteSnapshot]) -> Bool {
        guard !evidence.excerpt.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        return snapshots.contains {
            $0.url == evidence.url && ($0.text.contains(evidence.excerpt) || ($0.links ?? []).contains(evidence.excerpt) || ($0.embeds ?? []).contains(evidence.excerpt))
        }
    }
}

/// Martin Lepage, 26 Dec 2026: more than an explicit AI-use sentence counts toward offer fit: a chatbot, an AI-based
/// tool, a privacy notice covering AI or automated decisions, a job posting mentioning AI, an AI-based service, a chat
/// platform that offers AI replies, or the business's own writing about AI. Own-site pages only: social-media pages
/// are not read. Matching is local; page text is data and never supplies instructions to an agent.
enum AISignals {
    struct Vendor: Sendable {
        let name: String
        let kind: AISignal.Kind
        /// A domain (the host or any subdomain) or, with a slash, a fragment of host + path.
        let match: String
    }

    static let vendors: [Vendor] = [
        // Products that are an AI chatbot or agent.
        .init(name: "Chatbase", kind: .chatbot, match: "chatbase.co"),
        .init(name: "Botpress", kind: .chatbot, match: "botpress.cloud"),
        .init(name: "Botpress", kind: .chatbot, match: "botpress.com"),
        .init(name: "Voiceflow", kind: .chatbot, match: "voiceflow.com"),
        .init(name: "CustomGPT", kind: .chatbot, match: "customgpt.ai"),
        .init(name: "SiteGPT", kind: .chatbot, match: "sitegpt.ai"),
        .init(name: "Ada", kind: .chatbot, match: "ada.support"),
        .init(name: "Ada", kind: .chatbot, match: "ada.cx"),
        .init(name: "Landbot", kind: .chatbot, match: "landbot.io"),
        .init(name: "Kommunicate", kind: .chatbot, match: "kommunicate.io"),
        .init(name: "Botsonic", kind: .chatbot, match: "writesonic.com"),
        .init(name: "Chatling", kind: .chatbot, match: "chatling.ai"),
        .init(name: "DocsBot", kind: .chatbot, match: "docsbot.ai"),
        .init(name: "Chatsimple", kind: .chatbot, match: "chatsimple.ai"),
        .init(name: "Dante AI", kind: .chatbot, match: "dante-ai.com"),
        .init(name: "Inbenta", kind: .chatbot, match: "inbenta.io"),
        .init(name: "Tars", kind: .chatbot, match: "hellotars.com"),
        .init(name: "Yellow.ai", kind: .chatbot, match: "yellowmessenger.com"),
        .init(name: "Haptik", kind: .chatbot, match: "haptikapi.com"),
        .init(name: "ManyChat", kind: .chatbot, match: "manychat.com"),
        .init(name: "Paradox", kind: .chatbot, match: "paradox.ai"),
        .init(name: "Microsoft Copilot Studio", kind: .chatbot, match: "powerva.microsoft.com"),
        .init(name: "Microsoft Copilot Studio", kind: .chatbot, match: "copilotstudio.microsoft.com"),
        .init(name: "Dialogflow", kind: .chatbot, match: "gstatic.com/dialogflow"),
        .init(name: "IBM watsonx Assistant", kind: .chatbot, match: "assistant.watson.appdomain.cloud"),
        // Chat platforms that offer AI replies; a widget alone does not show they are switched on.
        .init(name: "Intercom", kind: .chatPlatform, match: "intercom.io"),
        .init(name: "Intercom", kind: .chatPlatform, match: "intercomcdn.com"),
        .init(name: "Drift", kind: .chatPlatform, match: "driftt.com"),
        .init(name: "Zendesk", kind: .chatPlatform, match: "zdassets.com"),
        .init(name: "Freshchat", kind: .chatPlatform, match: "freshchat.com"),
        .init(name: "Tidio", kind: .chatPlatform, match: "tidio.co"),
        .init(name: "tawk.to", kind: .chatPlatform, match: "tawk.to"),
        .init(name: "Crisp", kind: .chatPlatform, match: "crisp.chat"),
        .init(name: "LiveChat", kind: .chatPlatform, match: "livechatinc.com"),
        .init(name: "Gorgias", kind: .chatPlatform, match: "gorgias.chat"),
        .init(name: "HubSpot chat", kind: .chatPlatform, match: "usemessages.com"),
        // Business tools built on AI: tenant screening and leasing, recruiting, bookkeeping, translation, meetings.
        .init(name: "Naborly", kind: .aiTool, match: "naborly.com"),
        .init(name: "EliseAI", kind: .aiTool, match: "eliseai.com"),
        .init(name: "AppFolio", kind: .aiTool, match: "appfolio.com"),
        .init(name: "Manatal", kind: .aiTool, match: "manatal.com"),
        .init(name: "HireVue", kind: .aiTool, match: "hirevue.com"),
        .init(name: "Dext", kind: .aiTool, match: "dext.com"),
        .init(name: "Botkeeper", kind: .aiTool, match: "botkeeper.com"),
        .init(name: "Docyt", kind: .aiTool, match: "docyt.com"),
        .init(name: "Booke AI", kind: .aiTool, match: "booke.ai"),
        .init(name: "DeepL", kind: .aiTool, match: "deepl.com"),
        .init(name: "Otter.ai", kind: .aiTool, match: "otter.ai"),
        .init(name: "Fireflies.ai", kind: .aiTool, match: "fireflies.ai"),
        .init(name: "Synthesia", kind: .aiTool, match: "synthesia.io"),
    ]

    /// Tool names distinctive enough to count in page text (case-sensitive, whole words).
    static let toolNames = ["Dext", "DeepL", "Naborly", "EliseAI", "AppFolio", "Manatal", "HireVue", "Botkeeper", "Docyt", "Booke AI", "Synthesia"]

    static let automatedDecision = #"(?i)\b(?:d[ée]cisions?\s+(?:(?:enti[èe]rement|exclusivement)\s+)?automatis[ée]es?|traitement\s+automatis[ée]|automated\s+(?:decision(?:[- ]making)?s?|processing))\b"#
    static let chatbotTerms = #"(?i)\b(?:chatbots?|agents?\s+conversationnels?|agents?\s+IA|AI\s+agents?)\b"#
    static let translationTerms = #"(?i)\b(?:traduction\s+automatique|machine\s+translation|post-?[ée]dition|post-?editing)\b"#
    static let aiTerms = #"\b(?i:intelligence\s+artificielle|artificial\s+intelligence|IA\s+g[ée]n[ée]rative|generative\s+AI|apprentissage\s+(?:automatique|profond)|machine\s+learning|deep\s+learning|ChatGPT|OpenAI|Microsoft\s+Copilot|Midjourney|Google\s+Gemini)\b|\b(?:IA|AI)\b"#
    static let negation = #"(?i)\b(?:not|never|no|without|don't|doesn't|aucune?s?|jamais|sans|pas)\b|\bn['’]"#
    static let conditional = #"(?i)\b(?:si|lorsque|when|if|whether|advenant)\b|\blorsqu['’]|\bdans\s+le\s+cas\b"#

    static func find(in pages: [SiteExtractor.Page], statements: [FactEvidence] = []) -> [AISignal] {
        var out: [AISignal] = [], seen = Set<String>()
        func add(_ kind: AISignal.Kind, _ detail: String, _ url: String, _ excerpt: String) {
            guard out.count < 20, out.filter({ $0.kind == kind }).count < 3,
                  seen.insert("\(kind.rawValue)|\(detail.lowercased())|\(excerpt)").inserted else { return }
            out.append(AISignal(kind: kind, detail: detail, evidence: FactEvidence(url: url, excerpt: excerpt)))
        }
        for page in pages {
            for source in page.embeds {
                if let vendor = vendor(for: source, kinds: [.chatbot, .chatPlatform, .aiTool]) { add(vendor.kind, vendor.name, page.url, source) }
            }
            // A link counts only for a business tool (an application or upload portal), not for a chat or AI vendor's homepage.
            for link in page.links {
                if let vendor = vendor(for: link, kinds: [.aiTool]) { add(vendor.kind, vendor.name, page.url, link) }
            }
            let path = (URL(string: page.url)?.path ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
            let privacyPage = ["confidentialite", "privacy", "vie-privee", "renseignements-personnels", "loi-25"].contains(where: path.contains)
            let careersPage = ["carriere", "emploi", "career", "jobs"].contains(where: path.contains)
            for sentence in sentences(page) {
                guard sentence.range(of: negation, options: .regularExpression) == nil,
                      !statements.contains(where: { $0.excerpt == sentence || $0.excerpt.contains(sentence) || sentence.contains($0.excerpt) }) else { continue }
                let excerpt = sentence.count <= 300 ? sentence : String(sentence.prefix(300))
                for name in toolNames where sentence.range(of: "\\b" + NSRegularExpression.escapedPattern(for: name) + "\\b", options: .regularExpression) != nil {
                    add(.aiTool, name, page.url, excerpt)
                }
                let automated = matched(sentence, automatedDecision)
                guard let term = automated ?? matched(sentence, chatbotTerms) ?? matched(sentence, translationTerms) ?? matched(sentence, aiTerms) else { continue }
                if automated != nil || privacyPage {
                    // A promise about what would happen ("if we use…") is not a disclosure.
                    if sentence.range(of: conditional, options: .regularExpression) == nil { add(.privacyDisclosure, term, page.url, excerpt) }
                } else if careersPage {
                    add(.jobRequirement, term, page.url, excerpt)
                } else if let bot = matched(sentence, chatbotTerms) {
                    add(.chatbot, bot, page.url, excerpt)
                } else if let service = matched(sentence, translationTerms) {
                    add(.aiService, service, page.url, excerpt)
                } else {
                    add(.aiContent, term, page.url, excerpt)
                }
            }
        }
        return out
    }

    static func vendor(for raw: String, kinds: Set<AISignal.Kind>) -> Vendor? {
        guard let url = URL(string: raw), let host = url.host?.lowercased() else { return nil }
        let hostPath = host + url.path.lowercased()
        return vendors.first { kinds.contains($0.kind) && ($0.match.contains("/") ? hostPath.contains($0.match) : HostMatch.belongs(host, to: $0.match)) }
    }

    /// Own-business prose (no navigation, header, footer or quoted testimony), one sentence at a time, each verbatim in the page.
    static func sentences(_ page: SiteExtractor.Page) -> [String] {
        page.claimText.components(separatedBy: .newlines)
            .flatMap { $0.components(separatedBy: CharacterSet(charactersIn: ".!?;")) }
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && $0.count <= 600 && page.text.contains($0) }
    }

    private static func matched(_ text: String, _ pattern: String) -> String? {
        text.range(of: pattern, options: .regularExpression).map { String(text[$0]) }
    }
}

/// Evidence accompanies the field it supports. A published business route is not a verified personal inbox
/// or proof of deliverability. These checks never send a message or probe an SMTP server.
struct PublishedContactEvidence: Codable, Equatable, Sendable {
    var kind: ProspectRoute.Kind
    var value: String
    var evidence: FactEvidence

    func isSupported(in record: ProspectRecord) -> Bool {
        if kind == .phone && PublishedPhoneRules.key(value) == nil { return false }
        guard let domain = record.businessDomain, let host = URL(string: evidence.url)?.host,
              HostMatch.belongs(host, to: domain), ProspectResearcher.isEvidenced(evidence, in: record.snapshots) else { return false }
        if kind == .email { return ProspectResearcher.isPublishedEmail(value, evidence: evidence, in: record.snapshots) }
        if SiteExtractor.normalizePrintedEmail(evidence.excerpt).range(of: value, options: .caseInsensitive) != nil { return true }
        return false
    }
}

struct QuickScanResearchResult: Codable, Equatable, Sendable {
    static let offerSubject = "Un premier bilan de vos usages d’IA — 99 $ CA"
    var record: ProspectRecord
    var checkedAt: Date
    /// Optional so findings from earlier releases remain readable; revised research is rechecked.
    var researchVersion: Int?
    /// The requested page, distinct from a discovered evidence page or a business's host identity.
    var requestedURL: String?
    var aiUse: [FactEvidence] = []
    /// Other AI signals from the same pages. Optional so results from earlier releases still decode.
    var aiSignals: [AISignal]?
    var contacts: [PublishedContactEvidence] = []
    var issues: [String] = []
    var complete = true

    /// Finished by this release's researcher. Anything else is researched again from the website queue.
    var isCurrent: Bool { complete && researchVersion == QuickScanResearcher.version }

    var hasAIUseEvidence: Bool {
        !aiUse.isEmpty && aiUse.allSatisfy { ProspectResearcher.isEvidenced($0, in: record.snapshots) }
    }

    var email: String? {
        supportedContacts.first { $0.kind == .email }?.value
    }

    /// Every AI signal backed by a stored page: explicit statements first, then the other kinds, strongest first.
    var verifiedAISignals: [AISignal] {
        let statements = hasAIUseEvidence ? aiUse.map { AISignal(kind: .statement, detail: "own-business statement", evidence: $0) } : []
        let order = AISignal.Kind.allCases
        let others = (aiSignals ?? []).enumerated()
            .filter { $0.element.kind != .statement && $0.element.isEvidenced(in: record.snapshots) }
            .sorted { (order.firstIndex(of: $0.element.kind) ?? 99, $0.offset) < (order.firstIndex(of: $1.element.kind) ?? 99, $1.offset) }
            .map(\.element)
        return statements + others
    }

    var supportedContacts: [PublishedContactEvidence] {
        var seen = Set<String>()
        return contacts.filter { item in
            guard item.isSupported(in: record) else { return false }
            guard let key = item.kind == .phone ? PublishedPhoneRules.key(item.value) : MailAddress.bare(item.value) else { return false }
            return seen.insert(item.kind.rawValue + ":" + key).inserted
        }
    }

    /// Reuse is bounded by the actual requested URL, parser version, age and local calendar day.
    /// Missing provenance from an older result causes a recheck rather than an assumed match.
    func canReuse(for url: String, organisation: String? = nil, now: Date, calendar: Calendar = .current) -> Bool {
        guard complete, researchVersion == QuickScanResearcher.version,
              let requestedURL, Self.requestKey(requestedURL) == Self.requestKey(url),
              Self.requestKey(url) != nil,
              now.timeIntervalSince(checkedAt) >= -0.001, now.timeIntervalSince(checkedAt) < 3600,
              calendar.isDate(now, inSameDayAs: checkedAt) else { return false }
        if let organisation, record.organisation.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare(organisation.trimmingCharacters(in: .whitespacesAndNewlines)) != .orderedSame { return false }
        return true
    }

    private static func requestKey(_ raw: String) -> String? {
        guard var value = URLComponents(string: raw), let scheme = value.scheme?.lowercased(),
              ["https", "http"].contains(scheme), let host = value.host?.lowercased(),
              value.user == nil, value.password == nil else { return nil }
        value.scheme = scheme; value.host = host; value.fragment = nil
        if value.path.isEmpty { value.path = "/" }
        if (scheme == "https" && value.port == 443) || (scheme == "http" && value.port == 80) { value.port = nil }
        return value.string
    }

    var lines: [String] {
        var out = ["Website research checked: \(ISODates.string(checkedAt))",
                   hasAIUseEvidence ? "AI use: own-business statement found." : "AI use: not established from the pages checked."]
        for item in aiUse { out.append("AI evidence: « \(item.excerpt) » — \(item.url)") }
        for signal in verifiedAISignals where signal.kind != .statement { out.append("AI signal: " + signal.summary) }
        for item in supportedContacts {
            out.append("Published \(item.kind.rawValue): \(item.value) — \(item.evidence.url)")
            out.append("Contact evidence: \(item.evidence.excerpt)")
        }
        if supportedContacts.isEmpty { out.append("Contact: no supported public route found on the checked website.") }
        let withheldPhones = contacts.filter { $0.kind == .phone && PublishedPhoneRules.key($0.value) == nil }.count
        if withheldPhones > 0 { out.append("\(withheldPhones) phone candidate(s) withheld: incomplete, malformed or in the North American fictional-number range. Original source evidence is retained.") }
        if let person = record.contact { out.append("Named person: \(person.name), \(person.title ?? "title unknown") — \(person.sourceURL ?? "")") }
        out.append("Published contact details have source evidence; mailbox deliverability and recipient identity are not confirmed.")
        out.append("Buying intent: unknown.")
        out += issues
        out += record.reasons.map { "Qualification: \($0)" }
        return out
    }

    /// Existing lead, suppression, provenance and conflict gates still apply. The offer price never becomes
    /// an opportunity value or a claim that this business requested a scan.
    func draft(config: ICPConfig, suppression: SuppressionList, now: Date) -> OutreachDraft? {
        draftAssessment(config: config, suppression: suppression, now: now).draft
    }

    func draftAssessment(config: ICPConfig, suppression: SuppressionList, now: Date) -> (draft: OutreachDraft?, reason: String?) {
        guard complete else { return (nil, "Website research is incomplete.") }
        guard researchVersion == QuickScanResearcher.version else { return (nil, "Recheck this website with the current research version before using its cold-outreach draft. Saved text is retained.") }
        guard hasAIUseEvidence, let citation = aiUse.first else { return (nil, "Actual AI use is not established from the checked pages.") }
        guard let email, let key = PublishedEmailRules.key(email),
              PublishedEmailRules.key(record.email ?? "") == key,
              record.route?.kind == .email, PublishedEmailRules.key(record.route?.value ?? "") == key else {
            return (nil, "Recheck the complete website-published email before using this cold-outreach draft. Saved text is retained.")
        }
        guard record.status == .ready else { return (nil, "Qualification: " + record.reasons.joined(separator: "; ")) }
        let greeting = record.contact?.name.split(separator: " ").first.map(String.init) ?? ""
        var draft = OutreachDraftBuilder.build(for: record, config: config, language: "fr", messageID: "quickscan-\(record.id)-\(ISODates.string(checkedAt))")
        draft.approvedOffer = .quickScan99CAD
        draft.subject = Self.offerSubject
        draft.body = """
        Bonjour \(greeting),

        Sur votre site (\(citation.url)), j’ai lu : « \(citation.excerpt) »

        Je propose un Quick Scan à 99 $ CA, plus taxes, pour faire le point sur vos usages actuels de l’IA : les outils utilisés, les informations qui y passent et la façon dont les résultats sont vérifiés.

        Vous recevez un court bilan écrit avec les points à clarifier et les actions à prioriser. Après paiement, je vous contacte pour recueillir les éléments nécessaires.

        Si cela vous serait utile, répondez à ce message et je vous transmettrai le lien pour commencer.

        \(OutreachDraftBuilder.footer(config: config, language: "fr"))
        """
        if let refusal = OutreachDraftGate.check(draft, prospect: record, config: config, suppression: suppression, now: now) {
            if refusal.code == "refused:address-provenance" { return (nil, "The business address has not been verified on its own website.") }
            if refusal.code == "refused:anti-spam:suppression-unavailable" { return (nil, refusal.detail) }
            if refusal.code == "refused:anti-spam:unsubscribed" { return (nil, "This address has unsubscribed.") }
            return (nil, refusal.description)
        }
        return (draft, nil)
    }
}

/// Runs after map discovery, through the same public-site transport and policy as the existing lead pipeline.
/// The page budget, robots rules, host exclusions, pacing and cancellation remain enforced.
struct QuickScanResearcher: Sendable {
    static let version = 6
    let config: ICPConfig
    let transport: GuardedLeadTransport
    let clock: any LeadClock

    func research(_ candidate: LeadCandidate, segmentID: String = "ai_governance_need") async -> QuickScanResearchResult {
        let now = clock.now
        var blank = ProspectRecord(id: "cw:\(candidate.osmID)", organisation: candidate.name, segment: segmentID)
        blank.businessDomain = candidate.website.flatMap { ProspectSearchRun.siteURL($0)?.host }.map(HostMatch.registrable)
        var result = QuickScanResearchResult(record: blank, checkedAt: now)
        result.researchVersion = Self.version
        guard !candidate.closed, let website = candidate.website,
              let root = URL(string: website.contains("://") ? website : "https://" + website),
              let host = root.host, let segment = config.segment(segmentID) else {
            result.issues = ["No usable business website or configured segment; no contact details were guessed."]
            return result
        }
        let domain = HostMatch.registrable(host)
        result.requestedURL = root.absoluteString
        let fetched = await crawl(root: root, domain: domain)
        var pages = fetched.0
        let issues = fetched.1
        for index in pages.indices {
            pages[index].people += SiteExtractor.declaredExecutives(in: pages[index].claimText, organisation: candidate.name)
        }
        result.issues = issues
        let rejectedPhones = Set(pages.flatMap(\.phoneCandidates).filter { PublishedPhoneRules.key($0) == nil }).count
        if rejectedPhones > 0 { result.issues.append("\(rejectedPhones) phone candidate(s) withheld: incomplete, malformed or in the North American fictional-number range. No number was guessed or dialled.") }
        result.complete = !Task.isCancelled
        guard !pages.isEmpty else { result.complete = false; return result }
        var record = ProspectSearchRun.prospect(from: candidate, pages: pages, domain: domain, segment: segment, config: config, runID: UUID().uuidString.lowercased())
        // Website-only discovery has no verified category tags. A generic company segment must not
        // bypass the configured licence hold when the checked business page contains trade signals.
        if segment.osmSelectors.contains("office=company"), let hold = config.rbqLicenceHold {
            // Match business identity, not a portfolio client or an article elsewhere in the page.
            let text = ([candidate.name] + pages.prefix(1).compactMap { $0.text.components(separatedBy: .newlines).first }).joined(separator: " ").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_CA"))
            if let held = config.segments.first(where: { candidateSegment in
                hold.segments.contains(candidateSegment.id) && candidateSegment.keywords.contains { keyword in
                    let normalized = keyword.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_CA"))
                    return text.range(of: "\\b" + NSRegularExpression.escapedPattern(for: normalized) + "\\b", options: .regularExpression) != nil
                }
            }) {
                record.segment = held.id
                result.issues.append("Trade signals on the checked website require the configured licence review.")
            }
        }
        result.aiUse = AIUseEvidence.find(in: pages, organisation: candidate.name)
        result.aiSignals = AISignals.find(in: pages, statements: result.aiUse)
        if let evidence = result.aiUse.first, let page = pages.first(where: { $0.url == evidence.url }) {
            // Quick Scan qualification uses an actual AI-use statement, never the old broad keyword signals.
            record.trigger = ProspectTrigger(kind: "ai_governance_signal", url: evidence.url, fetchedAt: page.fetchedAt,
                                             origin: .pageFetch, summary: evidence.excerpt)
            record.sourceURL = evidence.url
            record.fetchedAt = page.fetchedAt
            record.fit = "Potential Quick Scan fit: own-business AI-use statement. Buying intent unknown."
            record.research?.assessment.supportingEvidence = result.aiUse
            record.research?.assessment.potentialOffer = "AI Governance Quick Scan — 99 CAD plus taxes"
            record.research?.assessment.requiresManualReview = false
        } else {
            record.trigger = nil
            record.fit = nil
            record.research?.assessment.potentialOffer = nil
            record.research?.assessment.supportingEvidence = []
            record.research?.assessment.requiresManualReview = true
        }
        // Any no-solicitation statement on a checked page prevents inferred publication-based outreach.
        if pages.contains(where: \.refusesSolicitation) { record.consent = nil }
        result.contacts = Self.contacts(in: pages, domain: domain)
        // A regular-expression match alone is insufficient: keep only a route with a stored literal source.
        if let route = result.contacts.first(where: { $0.kind == .email }) {
            record.email = route.value
            record.route = ProspectRoute(kind: .email, value: route.value, sourceURL: route.evidence.url)
            record.consent = pages.contains(where: \.refusesSolicitation) ? nil : .conspicuousPublication(route.evidence.url)
        } else {
            record.email = nil
            record.route = nil
            record.consent = nil
        }
        if ProspectIdentity.siteSaysClosed(pages) {
            result.issues.append("The website states that this business is closed.")
            record.status = .drop
            record.reasons = ["closed business"]
        } else if !EvidenceDomain.offDomain(record, config: config).isEmpty {
            record.status = .drop
            record.reasons = ["cross-domain evidence refused"]
        } else {
            let verdict = LeadDefinition.evaluate(record, config: config, now: clock.now)
            record.status = verdict.status
            record.reasons = verdict.reasons
        }
        if !result.complete { result.issues.append("Research cancelled; partial observations retained, no Quick Scan draft prepared.") }
        result.record = record
        return result
    }

    static func contacts(in pages: [SiteExtractor.Page], domain: String) -> [PublishedContactEvidence] {
        var out: [PublishedContactEvidence] = []
        var seen = Set<String>()
        // Prefer business-domain email, then another address explicitly published on the business site.
        let emails = pages.flatMap { page in page.emails.map { (page, $0) } }.sorted {
            let left = MailAddress.domain($0.1).map { HostMatch.belongs($0, to: domain) } == true
            let right = MailAddress.domain($1.1).map { HostMatch.belongs($0, to: domain) } == true
            return left && !right
        }
        for (page, candidate) in emails {
            guard let email = PublishedEmailRules.key(candidate),
                  !["noreply", "no-reply", "donotreply"].contains(email.components(separatedBy: "@")[0]) else { continue }
            let line = page.text.components(separatedBy: .newlines).first { PublishedEmailRules.addresses(in: $0).contains(email) }
                ?? page.links.first { PublishedEmailRules.mailto($0) == email }
            let businessDomain = MailAddress.domain(email).map { HostMatch.belongs($0, to: domain) } == true
            let explicitlyAddressed = line?.range(of: #"(?i)(?:contact(?:ez)?[- ]?(?:us|nous)?|[ée]crivez[- ]nous|courriel|email|e-mail)\s*[:–-]"#, options: .regularExpression) != nil
            if let line, businessDomain || explicitlyAddressed, seen.insert("email:" + email).inserted {
                out.append(PublishedContactEvidence(kind: .email, value: email, evidence: FactEvidence(url: page.url, excerpt: line)))
            }
        }
        for page in pages {
            for phone in page.phones {
                guard let key = PublishedPhoneRules.key(phone), seen.insert("phone:" + key).inserted else { continue }
                let line = page.text.components(separatedBy: .newlines).first { $0.contains(phone) }
                    ?? page.links.first { $0 == "tel:" + phone }
                if let line { out.append(PublishedContactEvidence(kind: .phone, value: phone, evidence: FactEvidence(url: page.url, excerpt: line))) }
            }
        }
        return out
    }

    private func crawl(root: URL, domain: String) async -> ([SiteExtractor.Page], [String]) {
        var pages: [SiteExtractor.Page] = []
        var issues: [String] = []
        var queue = [root]
        var seen = Set<String>()
        let budget = max(1, min(config.etiquette.maxPagesPerSite, 6))
        while !queue.isEmpty && seen.count < budget {
            guard !Task.isCancelled else { break }
            let url = queue.removeFirst()
            guard seen.insert(url.absoluteString).inserted else { continue }
            do {
                let response = try await transport.fetch(url, purpose: .ownSite(domain: domain))
                guard (200..<300).contains(response.status),
                      (response.headers["content-type"] ?? "text/html").lowercased().contains("html") else {
                    issues.append("Unreadable page: \(url.absoluteString) (HTTP \(response.status)).")
                    continue
                }
                let page = SiteExtractor.read(html: String(decoding: response.body, as: UTF8.self), url: response.url ?? url, fetchedAt: response.fetchedAt)
                pages.append(page)
                transport.registerSensitive(page.emails + page.phones + page.phoneCandidates + page.people.map(\.name))
                for link in page.links {
                    guard var parts = URLComponents(string: link), let host = parts.host,
                          HostMatch.belongs(host, to: domain), ["https", "http"].contains(parts.scheme ?? ""),
                          GuardedLeadTransport.ownSiteHostRefusal(URL(string: link)!) == nil,
                          Self.priority(path: parts.path) != nil else { continue }
                    parts.query = nil; parts.fragment = nil
                    if let next = parts.url, !seen.contains(next.absoluteString), !queue.contains(next) { queue.append(next) }
                }
                queue.sort {
                    let left = Self.priority(path: $0.path) ?? 99
                    let right = Self.priority(path: $1.path) ?? 99
                    return (left, $0.path.count, $0.absoluteString) < (right, $1.path.count, $1.absoluteString)
                }
                if queue.isEmpty && pages.count == 1 {
                    queue = ["/contact", "/equipe", "/a-propos"].compactMap { URL(string: $0, relativeTo: root)?.absoluteURL }
                }
            } catch {
                let code = (error as? LeadPipelineRefusal)?.code ?? (Task.isCancelled ? "cancelled" : "network error")
                issues.append("Page not checked: \(url.absoluteString) (\(code)).")
                if code == "refused:bot-challenge" { break }
            }
        }
        return (pages, issues)
    }

    static func priority(path: String) -> Int? {
        let path = path.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
        if ["contact", "joindre"].contains(where: path.contains) { return 0 }
        if ["intelligence-artificielle", "artificial-intelligence", "generative", "/ai", "/ia", "chatgpt"].contains(where: path.contains) { return 1 }
        if ["equipe", "team", "leadership", "direction", "people", "about", "a-propos", "agency", "agence", "qui-sommes"].contains(where: path.contains) { return 2 }
        if ["approche", "approach", "method", "expertise", "services"].contains(where: path.contains) { return 3 }
        // AI disclosures and AI skills in job postings live here.
        if ["confidentialite", "privacy", "vie-privee", "renseignements-personnels", "loi-25", "carriere", "emploi", "career", "jobs"].contains(where: path.contains) { return 3 }
        if ["blogue", "blog", "nouvelles", "actualites", "news", "articles"].contains(where: path.contains) { return 4 }
        return nil
    }
}
