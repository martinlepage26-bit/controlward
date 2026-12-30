import Foundation

@MainActor
enum OracleGapTests {
    static func run() async -> Bool {
        let cases: [(String, () async throws -> Void)] = [
            ("legacy default, explicit opt-in and separate endpoint-bound credentials", providerSelection),
            ("counted pages preserve GAP identity, routing, retirement and reactivation", lifecycle),
            ("HTTP, contract and record failures preserve every local signal", rejectedReads),
            ("late cancellation and configuration changes discard buffered pages", cancelledReads),
        ]
        var passed = 0
        for (name, test) in cases {
            do { try await test(); passed += 1; print("PASS  Oracle GAP: \(name)") }
            catch { print("FAIL  Oracle GAP: \(name): \(error)") }
        }
        print("Oracle GAP tests: \(passed)/\(cases.count) passed")
        return passed == cases.count
    }

    private static func expect(_ ok: Bool, _ message: String) throws {
        if !ok { throw SmokeTestFailure.failed(message) }
    }

    private static let endpoint = "https://gap.example.invalid/custom/approved-read"

    private actor Handler: HTTPTransport {
        let bearer = "fixture-" + UUID().uuidString
        private var replies: [HTTPResponse] = []
        private(set) var reads: [URLRequest] = []
        private var holdAt: Int?
        private var waiter: CheckedContinuation<Void, Never>?
        var waiting: Bool { waiter != nil }

        func load(_ replies: [HTTPResponse], holdAt: Int? = nil) {
            self.replies = replies
            self.holdAt = holdAt
            reads = []
        }

        func resume() { waiter?.resume(); waiter = nil }

        func send(_ request: URLRequest) async throws -> HTTPResponse {
            reads.append(request)
            guard request.value(forHTTPHeaderField: "Authorization") == "Bearer \(bearer)" else {
                return HTTPResponse(status: 401, headers: [:], body: Data())
            }
            guard !replies.isEmpty else { throw SmokeTestFailure.failed("Unexpected extra page request") }
            let response = replies.removeFirst()
            if reads.count == holdAt { await withCheckedContinuation { waiter = $0 } }
            return response
        }
    }

    @MainActor
    private struct Fixture {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("cw-oracle-\(UUID())", isDirectory: true)
        let oracle = Handler()
        let oracleKeys = InMemorySecretStore()
        let supabase = GapAnalysisTests.FakeSupabase(key: GapAnalysisTests.key)
        let supabaseKeys = InMemorySecretStore([.gaps: GapAnalysisTests.key])
        let store: AppStore

        init() throws {
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            let file = root.appendingPathComponent("workspace.json")
            // A workspace written before provider selection existed.
            try Data(#"{"researchMigrationComplete":true}"#.utf8).write(to: file)
            store = AppStore(storageURL: file, secrets: supabaseKeys, transport: supabase,
                             oracleGapSecrets: oracleKeys, oracleGapTransport: oracle)
        }

        func configureOracle() {
            store.setGapProvider(.oracle)
            store.setEndpoint(endpoint, for: .gaps)
            store.setAPIKey(oracle.bearer, for: .gaps)
        }
        func remove() { try? FileManager.default.removeItem(at: root) }
    }

    private static func row(_ id: Int, label: String = "Synthetic gap") -> [String: Any] {
        ["id": String(id), "status": "active", "market_key": "fixture", "cluster_label": label,
         "category": NSNull(), "summary": NSNull(), "gap_scores": NSNull()]
    }

    private static func page(_ rows: [[String: Any]], total: Int, start: Int = 0,
                             snapshot: String = "8123", complete: Bool = true) -> [String: Any] {
        ["contract": "controlward.gaps.v1", "snapshot": snapshot, "start_at": start,
         "total": total, "complete": complete, "items": rows]
    }

    private static func response(_ body: Any, status: Int = 200, type: String = "application/json; charset=UTF-8") throws -> HTTPResponse {
        HTTPResponse(status: status, headers: ["content-type": type], body: try JSONSerialization.data(withJSONObject: body))
    }

    private static func providerSelection() async throws {
        let f = try Fixture(); defer { f.remove() }
        let store = f.store
        try expect(store.workspace.gapProvider == .supabase, "legacy workspace selected Oracle")
        store.setEndpoint(GapAnalysisTests.url, for: .gaps)
        try expect(await store.verifyConnector(.gaps), "legacy Supabase verification failed")
        store.setGapProvider(.oracle)
        try expect(store.endpoint(for: .gaps).isEmpty && !store.hasKey(.gaps), "Supabase setup crossed into Oracle")
        for url in ["http://gap.example.invalid/read", "https://user@gap.example.invalid/read", endpoint + "?token=fixture", endpoint + "#fragment"] {
            store.setEndpoint(url, for: .gaps)
            try expect(store.endpoint(for: .gaps).isEmpty, "unsafe Oracle URL was saved")
        }
        store.setEndpoint(endpoint, for: .gaps)
        store.setAPIKey("two\nlines", for: .gaps)
        try expect(!store.hasKey(.gaps), "malformed bearer reached secure storage")
        try expect(await store.importGaps().status == "failed", "missing bearer succeeded")
        try expect(await f.oracle.reads.isEmpty, "credential-free request sent")
        store.setAPIKey(f.oracle.bearer, for: .gaps)
        store.setEndpoint(endpoint + "-changed", for: .gaps)
        try expect(await store.importGaps().status == "failed", "bearer followed an edited handler URL")
        try expect(await f.oracle.reads.isEmpty, "misbound bearer reached transport")
        store.setEndpoint(endpoint, for: .gaps)
        store.setAPIKey("fixture-wrong-\(UUID())", for: .gaps)
        await f.oracle.load([try response(page([], total: 0))])
        try expect(await store.verifyConnector(.gaps) == false, "rejected bearer verified")
        store.setAPIKey(f.oracle.bearer, for: .gaps)
        let reloaded = AppStore(storageURL: store.storageURL, secrets: f.supabaseKeys, transport: f.supabase,
                                oracleGapSecrets: f.oracleKeys, oracleGapTransport: f.oracle)
        try expect(reloaded.workspace.gapProvider == .oracle && reloaded.endpoint(for: .gaps) == endpoint, "selection failed to round-trip")
        await f.oracle.load([try response(page([], total: 0))])
        try expect(await reloaded.verifyConnector(.gaps), "configured Oracle verification failed")
        reloaded.removeAPIKey(for: .gaps)
        reloaded.setGapProvider(.supabase)
        try expect(reloaded.endpoint(for: .gaps) == GapAnalysisTests.url && reloaded.hasKey(.gaps), "Oracle edit removed Supabase setup")
        try expect(await reloaded.verifyConnector(.gaps), "could not switch back to the legacy connector")
        try expect(f.supabase.readCount == 2, "Oracle requests reached Supabase")
        var imported = PersistentWorkspace()
        imported.gapProvider = .oracle
        imported.connectorEndpoints["oracleGaps"] = endpoint + "-from-backup"
        let backup = try JSONEncoder().encode(ControlWardBackup(workspace: imported))
        try reloaded.restoreControlWardBackup(backup, confirmed: true)
        try expect(reloaded.workspace.gapProvider == .supabase && reloaded.endpoint(for: .gaps) == GapAnalysisTests.url,
                   "backup changed the active GAP source")
    }

    private static func lifecycle() async throws {
        let f = try Fixture(); defer { f.remove() }
        let store = f.store
        store.setEndpoint(GapAnalysisTests.url, for: .gaps)
        f.supabase.clusters = [GapAnalysisTests.cluster("1", label: "Former title", total: 0.3)]
        _ = await store.importGaps()
        var original = try requireSignal(store, "gap:1")
        original.owner = "Fixture owner"; original.status = .routed; original.nextAction = "Call on Friday"
        store.update(original)
        var local = Signal(); local.sourceID = "manual:fixture"; store.add(local)
        f.configureOracle()

        var first = row(1, label: "Revised title")
        first["gap_scores"] = ["total_score": 0.82, "intensity_score": 0.6, "segment_score": 0.9,
                               "frequency_score": NSNull(), "wtp_score": NSNull(), "breadth_score": NSNull(), "workaround_score": NSNull()] as [String: Any]
        let firstPage = try response(page([first] + (2...100).map { row($0) }, total: 200, complete: false))
        let lastPage = try response(page((101...199).map { row($0) } + [row(9_007_199_254_740_993)], total: 200, start: 100))
        await f.oracle.load([firstPage, lastPage])
        let imported = await store.importGaps()
        try expect(imported.status == "synced" && imported.snapshotSchema == "controlward.gaps.v1" && store.signals.count == 201, "two full pages did not reconcile")
        let updated = try requireSignal(store, "gap:1")
        try expect(updated.id == original.id && updated.owner == original.owner && updated.status == .routed &&
                   updated.nextAction == original.nextAction && updated.title == "Market gap: Revised title", "update lost local routing or identity")
        try expect(updated.priority == 82 && updated.intentScore == 60 && updated.fitScore == 90, "score projection differs")
        _ = try requireSignal(store, "gap:9007199254740993")
        let reads = await f.oracle.reads
        try expect(reads.count == 2, "unexpected number of GETs")
        for (index, request) in reads.enumerated() {
            let parts = request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
            let query = parts?.queryItems ?? []
            let expected = [URLQueryItem(name: "start_at", value: String(index * 100))] +
                (index == 0 ? [] : [URLQueryItem(name: "snapshot", value: "8123")])
            try expect(request.httpMethod == "GET" && request.httpBody == nil && parts?.scheme == "https" &&
                       parts?.host == "gap.example.invalid" && parts?.path == "/custom/approved-read" &&
                       query == expected && request.value(forHTTPHeaderField: "apikey") == nil, "incorrect route, auth headers or continuation")
        }
        await f.oracle.load([firstPage, lastPage])
        let replay = await store.importGaps()
        try expect(replay.detail?.contains("200 unchanged") == true, "replay was not idempotent")
        let empty = try response(page([], total: 0, snapshot: "8124"))
        await f.oracle.load([empty])
        try expect(await store.verifyConnector(.gaps) && store.activeSignals.count == 201, "Verify changed local records")
        await f.oracle.load([empty])
        let retired = await store.importGaps()
        try expect(retired.detail?.contains("200 retired") == true && store.activeSignals == [local], "explicit complete empty snapshot did not retire only gaps")
        await f.oracle.load([try response(page([first], total: 1, snapshot: "8125"))])
        _ = await store.importGaps()
        try expect(try requireSignal(store, "gap:1") == updated && store.signals.count == 201, "reactivation replaced the original signal")
    }

    private static func requireSignal(_ store: AppStore, _ id: String) throws -> Signal {
        guard let signal = store.signals.first(where: { $0.sourceID == id }) else { throw SmokeTestFailure.failed("Expected synthetic signal missing") }
        return signal
    }

    private static func rejectedReads() async throws {
        let f = try Fixture(); defer { f.remove() }
        f.configureOracle()
        var existing = Signal(); existing.sourceID = "gap:3"; existing.sourceActive = true; f.store.add(existing)
        var logs: [String] = []
        f.store.syncLogSink = { logs.append($0) }
        let empty = page([], total: 0)
        let first = try response(page((1...100).map { row($0) }, total: 101, complete: false))
        var cases: [(String, [HTTPResponse])] = []
        for status in [204, 206, 301, 401, 403, 404, 500] {
            cases.append(("HTTP \(status)", [try response(["error": f.oracle.bearer], status: status)]))
        }
        for (name, body) in [("bare array", [] as Any), ("unversioned ORDS collection", ["items": []] as Any)] {
            cases.append((name, [try response(body)]))
        }
        cases.append(("wrong media type", [try response(empty, type: "text/html")]))
        cases.append(("truncated JSON", [HTTPResponse(status: 200, headers: ["content-type": "application/json"], body: Data("{".utf8))]))
        var ranged = try response(empty); ranged.headers["Content-Range"] = "items 0-0/*"
        cases.append(("partial representation", [ranged]))
        for field in empty.keys {
            var body = empty; body.removeValue(forKey: field)
            cases.append(("missing \(field)", [try response(body)]))
        }
        for (field, value) in [("contract", "v2" as Any), ("snapshot", "01"), ("start_at", 1),
                               ("total", -1), ("total", 100_001), ("complete", false), ("hasMore", true), ("items", NSNull())] {
            var body = empty; body[field] = value
            cases.append(("invalid \(field)", [try response(body)]))
        }
        cases.append(("short nonterminal page", [try response(page([row(1)], total: 101, complete: false))]))
        cases.append(("excess items", [try response(page([row(1), row(2)], total: 1))]))
        cases.append(("early terminal flag", [try response(page((1...100).map { row($0) }, total: 101))]))
        for (name, last) in [
            ("changed SCN", page([row(101)], total: 101, start: 100, snapshot: "8124")),
            ("changed count", page([], total: 100, start: 100)),
            ("repeated offset", page([row(101)], total: 101)),
            ("missing terminal row", page([], total: 101, start: 100)),
            ("overlap", page([row(100)], total: 101, start: 100)),
            ("out of order", page([row(5)], total: 101, start: 100))
        ] { cases.append((name, [first, try response(last)])) }
        cases.append(("later auth failure", [first, try response(["error": f.oracle.bearer], status: 401)]))
        cases.append(("same-page duplicate", [try response(page([row(1), row(1)], total: 2))]))
        var score = ["total_score": 0.3, "frequency_score": 0.2, "intensity_score": 0.1, "breadth_score": 0,
                     "wtp_score": 0, "workaround_score": 0, "segment_score": 1]
        score["total_score"] = 1.1
        for field in ["category", "summary", "gap_scores"] {
            var record = row(101); record.removeValue(forKey: field)
            cases.append(("missing nullable \(field)", [first, try response(page([record], total: 101, start: 100))]))
        }
        for (field, value) in [("id", "01" as Any), ("id", 1), ("status", "retired"), ("market_key", NSNull()),
                               ("cluster_label", " \t"), ("summary", 9), ("gap_scores", [] as [Int]),
                               ("gap_scores", ["total_score": 0.2]), ("gap_scores", score)] {
            var record = row(101); record[field] = value
            cases.append(("invalid record \(field)", [first, try response(page([record], total: 101, start: 100))]))
        }
        for (name, replies) in cases {
            await f.oracle.load(replies)
            let failed = await f.store.importGaps()
            try expect(failed.status == "failed" && f.store.signals == [existing], "\(name) allowed reconciliation")
            let count = await f.oracle.reads.count
            try expect(count == replies.count, "\(name) stopped on the wrong page")
        }
        print("Oracle GAP rejected \(cases.count) synthetic HTTP, page and record failures without changing signals")
        await f.oracle.load([first, try response(["items": []])])
        try expect(await f.store.verifyConnector(.gaps) == false, "Verify accepted an incomplete snapshot")
        let saved = try String(contentsOf: f.store.storageURL, encoding: .utf8)
        try expect(!saved.contains(f.oracle.bearer) && !logs.joined().contains(f.oracle.bearer) &&
                   !(f.store.notice ?? "").contains(f.oracle.bearer), "bearer leaked in a diagnostic or local record")
    }

    private static func cancelledReads() async throws {
        for change in ["cancel", "provider", "endpoint", "bearer"] {
            let f = try Fixture(); defer { f.remove() }
            f.configureOracle()
            var existing = Signal(); existing.sourceID = "gap:400"; existing.sourceActive = true; f.store.add(existing)
            let pages = [try response(page((1...100).map { row($0) }, total: 101, complete: false)),
                         try response(page([row(101)], total: 101, start: 100))]
            await f.oracle.load(pages, holdAt: 2)
            let pending = Task { await f.store.importGaps() }
            let deadline = ContinuousClock.now.advanced(by: .seconds(4))
            while !(await f.oracle.waiting), ContinuousClock.now < deadline { try await Task.sleep(for: .milliseconds(5)) }
            guard await f.oracle.waiting else { pending.cancel(); await f.oracle.resume(); throw SmokeTestFailure.failed("Continuation page did not arrive") }
            switch change {
            case "provider": f.store.setGapProvider(.supabase)
            case "endpoint": f.store.setEndpoint(endpoint + "-new", for: .gaps)
            case "bearer": f.store.setAPIKey("fixture-\(UUID())", for: .gaps)
            default: pending.cancel()
            }
            let disk = try Data(contentsOf: f.store.storageURL)
            await f.oracle.resume()
            let result = await pending.value
            try expect(result.status == "cancelled" && f.store.signals == [existing] &&
                       (try Data(contentsOf: f.store.storageURL)) == disk, "\(change) published a stale snapshot or health result")
        }
    }
}
