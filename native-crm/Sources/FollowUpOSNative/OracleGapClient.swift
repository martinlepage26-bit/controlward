import Foundation

enum OracleGapError: LocalizedError {
    case endpoint, bearer, page, record

    var errorDescription: String? {
        switch self {
        case .endpoint: "Save the full HTTPS Oracle GAP handler URL, without credentials, query, or fragment."
        case .bearer: "Save a scoped, short-lived Oracle GAP bearer for the selected endpoint in Settings."
        case .page: "Oracle did not return a complete, consistent controlward.gaps.v1 snapshot."
        case .record: "An Oracle GAP record failed controlward.gaps.v1 validation."
        }
    }
}

/// This entire envelope lives in the Oracle-specific Keychain item. A restored or edited URL
/// cannot redirect an already-saved bearer to a different handler.
struct OracleGapCredential: Codable {
    let endpoint: String
    let bearer: String

    static func handlerURL(_ endpoint: String) throws -> URL {
        guard let parts = URLComponents(string: endpoint, encodingInvalidCharacters: false),
              parts.scheme?.lowercased() == "https", let host = parts.host, !host.isEmpty,
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.count > 1, let url = parts.url else { throw OracleGapError.endpoint }
        return url
    }

    static func isBearer(_ value: String) -> Bool {
        (1...8192).contains(value.utf8.count) &&
            value.range(of: #"\A[A-Za-z0-9._~+/-]+=*\z"#, options: .regularExpression) != nil
    }

    static func keychainValue(endpoint: String, bearer: String) throws -> String {
        let url = try handlerURL(endpoint)
        guard isBearer(bearer) else { throw OracleGapError.bearer }
        let item = Self(endpoint: url.absoluteString, bearer: bearer)
        return String(decoding: try JSONEncoder().encode(item), as: UTF8.self)
    }
}

/// The paired media handler in native-crm/oracle emits one counted page at a pinned SCN.
/// Continuations are constructed from validated integers on the same configured URL.
struct OracleGapClient: GapReader {
    static let pageSize = 100
    static let maxRecords = 100_000
    private let url: URL
    private let bearer: String
    private let transport: any HTTPTransport

    init(endpoint: String, storedCredential: String, transport: any HTTPTransport) throws {
        url = try OracleGapCredential.handlerURL(endpoint)
        guard let item = try? JSONDecoder().decode(OracleGapCredential.self, from: Data(storedCredential.utf8)),
              item.endpoint == url.absoluteString, OracleGapCredential.isBearer(item.bearer)
        else { throw OracleGapError.bearer }
        bearer = item.bearer
        self.transport = transport
    }

    func verify(requireCurrent: @Sendable () async throws -> Void) async throws {
        _ = try await activeClusters(requireCurrent: requireCurrent)
    }

    func activeClusters(requireCurrent: @Sendable () async throws -> Void = {}) async throws -> [GapCluster] {
        var snapshot: String?
        var total: Int?
        var lastID: Int64 = 0
        var clusters: [GapCluster] = []
        while true {
            try await requireCurrent()
            try Task.checkCancellation()
            let start = clusters.count
            let page = try await readPage(start: start, snapshot: snapshot)
            try await requireCurrent()
            try Task.checkCancellation()
            guard page.contract == GapProvider.oracle.snapshotSchema,
                  let scn = Int64(page.snapshot), scn > 0, String(scn) == page.snapshot,
                  snapshot == nil || snapshot == page.snapshot, total == nil || total == page.total,
                  page.startAt == start, (start...Self.maxRecords).contains(page.total),
                  page.items.count == min(Self.pageSize, page.total - start),
                  page.complete == (start + page.items.count == page.total)
            else { throw OracleGapError.page }
            snapshot = page.snapshot
            total = page.total
            for row in page.items {
                guard row.numericID > lastID else { throw OracleGapError.record }
                lastID = row.numericID
                clusters.append(row.cluster)
            }
            if page.complete {
                try Task.checkCancellation()
                return clusters
            }
        }
    }

    private func readPage(start: Int, snapshot: String?) async throws -> Page {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { throw OracleGapError.endpoint }
        var query = [URLQueryItem(name: "start_at", value: String(start))]
        if let snapshot { query.append(URLQueryItem(name: "snapshot", value: snapshot)) }
        parts.queryItems = query
        guard let pageURL = parts.url else { throw OracleGapError.endpoint }
        var request = URLRequest(url: pageURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization")
        let response: HTTPResponse
        do { response = try await transport.send(request) }
        catch is CancellationError { throw CancellationError() }
        catch { throw IntegrationError.transport("Oracle GAP read") }
        guard response.status == 200 else {
            throw IntegrationError.http(status: response.status, code: nil, context: "Oracle GAP read")
        }
        let mediaType = response.headers.first { $0.key.lowercased() == "content-type" }?.value
            .components(separatedBy: ";").first?.trimmingCharacters(in: .whitespaces).lowercased()
        guard mediaType == "application/json", !response.headers.keys.contains(where: { $0.lowercased() == "content-range" }),
              response.body.count <= 4 * 1024 * 1024 else { throw OracleGapError.page }
        do { return try JSONDecoder().decode(Page.self, from: response.body) }
        catch let error as OracleGapError { throw error }
        catch { throw OracleGapError.page }
    }

    private struct Page: Decodable {
        let contract: String
        let snapshot: String
        let startAt: Int
        let total: Int
        let complete: Bool
        let items: [Row]

        enum CodingKeys: String, CodingKey { case contract, snapshot, startAt = "start_at", total, complete, items }

        init(from decoder: Decoder) throws {
            let fields = try OracleGapClient.fields(CodingKeys.self, in: decoder)
            contract = try fields.decode(String.self, forKey: .contract)
            snapshot = try fields.decode(String.self, forKey: .snapshot)
            startAt = try fields.decode(Int.self, forKey: .startAt)
            total = try fields.decode(Int.self, forKey: .total)
            complete = try fields.decode(Bool.self, forKey: .complete)
            items = try fields.decode([Row].self, forKey: .items)
        }
    }

    /// Reject competing continuations or error indicators alongside an otherwise valid empty page.
    private struct FieldName: CodingKey {
        let stringValue: String
        var intValue: Int? { nil }
        init(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { return nil }
    }

    private static func fields<Key: CodingKey>(_ keys: Key.Type, in decoder: Decoder) throws -> KeyedDecodingContainer<Key> {
        let names = try decoder.container(keyedBy: FieldName.self).allKeys
        guard names.allSatisfy({ Key(stringValue: $0.stringValue) != nil }) else { throw OracleGapError.page }
        return try decoder.container(keyedBy: keys)
    }

    private struct Row: Decodable {
        let numericID: Int64
        let cluster: GapCluster

        enum Keys: String, CodingKey {
            case id, status, market = "market_key", label = "cluster_label", category, summary, scores = "gap_scores"
        }

        init(from decoder: Decoder) throws {
            let fields = try OracleGapClient.fields(Keys.self, in: decoder)
            let id = try fields.decode(String.self, forKey: .id)
            let market = try fields.decode(String.self, forKey: .market)
            let label = try fields.decode(String.self, forKey: .label)
            // decode(Optional.self) requires the key, including when its value is JSON null.
            let category = try fields.decode(String?.self, forKey: .category)
            let summary = try fields.decode(String?.self, forKey: .summary)
            guard let number = Int64(id), number > 0, String(number) == id,
                  try fields.decode(String.self, forKey: .status) == "active",
                  !market.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, market.unicodeScalars.count <= 256,
                  !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, label.unicodeScalars.count <= 512,
                  category.map({ (1...128).contains($0.unicodeScalars.count) }) ?? true,
                  summary.map({ (1...1000).contains($0.unicodeScalars.count) }) ?? true
            else { throw OracleGapError.record }
            numericID = number
            var scores: GapScores?
            if try !fields.decodeNil(forKey: .scores) {
                let values = try OracleGapClient.fields(GapScores.CodingKeys.self, in: fields.superDecoder(forKey: .scores))
                func score(_ key: GapScores.CodingKeys) throws -> Double? {
                    guard let value = try values.decode(Double?.self, forKey: key) else { return nil }
                    guard value.isFinite, (0...1).contains(value) else { throw OracleGapError.record }
                    return value
                }
                scores = try GapScores(total: score(.total), frequency: score(.frequency), intensity: score(.intensity),
                                       breadth: score(.breadth), willingnessToPay: score(.willingnessToPay),
                                       workaround: score(.workaround), segment: score(.segment))
            }
            cluster = GapCluster(id: id, marketKey: market, category: category, label: label, summary: summary, scores: scores)
        }
    }
}
