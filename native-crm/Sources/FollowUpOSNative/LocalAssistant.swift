import Foundation
import Combine

/// Loopback-only guard so ControlWard's local AI client never sends CRM or vault context off-device.
enum LocalAssistantEndpointPolicy {
    static let defaultMCPHostURL = URL(string: "http://127.0.0.1:41920")!
    static let defaultOllamaURL = URL(string: "http://127.0.0.1:11434")!

    static func validatedLoopback(_ raw: String) -> URL? {
        guard let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
              let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = url.host?.lowercased(),
              ["127.0.0.1", "localhost", "::1"].contains(host) else {
            return nil
        }
        return url
    }
}

enum LocalModelSelection {
    static let auto = "auto"
    static let defaultPrimaryModel = "qwen3.8:27b"

    /// Filters out embedding-only models and prioritizes Qwen local models first.
    static func chatModels(from installed: [String]) -> [String] {
        let filtered = installed.filter { !$0.lowercased().contains("embed") }
        return filtered.sorted { a, b in
            let aPrimary = a == defaultPrimaryModel
            let bPrimary = b == defaultPrimaryModel
            if aPrimary != bPrimary { return aPrimary }
            let aQwen = a.lowercased().contains("qwen")
            let bQwen = b.lowercased().contains("qwen")
            if aQwen != bQwen { return aQwen }
            return a.localizedCaseInsensitiveCompare(b) == .orderedAscending
        }
    }

    static func resolveDirectModel(selected: String, installed: [String]) -> String {
        if selected != auto { return selected }
        return chatModels(from: installed).first ?? defaultPrimaryModel
    }

    static func displayLabel(for modelID: String) -> String {
        switch modelID {
        case auto: "Auto (Qwen local)"
        case "qwen3.8:27b": "qwen3.8:27b (Local Qwen)"
        default: modelID
        }
    }
}

struct LocalMCPServerStatus: Codable, Equatable, Identifiable, Sendable {
    let name: String
    let connected: Bool
    let toolCount: Int
    let error: String?

    var id: String { name }
}

struct LocalHostOllamaSummary: Codable, Equatable, Sendable {
    let url: String
    let reachable: Bool
    let error: String?
    let models: [String]
}

struct LocalMCPHostHealth: Codable, Equatable, Sendable {
    let ok: Bool
    let service: String
    let bind: String
    let ollama: LocalHostOllamaSummary
    let mcpServers: [LocalMCPServerStatus]
    let totalTools: Int
}

struct LocalToolTrace: Codable, Equatable, Identifiable, Sendable {
    let step: Int
    let server: String
    let tool: String
    let ok: Bool
    let durationMs: Int
    let preview: String

    var id: String { "\(step)-\(server)-\(tool)-\(durationMs)" }
}

struct LocalHostChatResponse: Codable, Equatable, Sendable {
    let model: String
    let reply: String
    let thinking: String?
    let toolTrace: [LocalToolTrace]
    let elapsedMs: Int
}

struct LocalChatHistoryItem: Codable, Equatable, Sendable {
    let role: String
    let content: String
}

struct LocalHostChatRequest: Codable, Equatable, Sendable {
    let prompt: String
    let model: String
    let history: [LocalChatHistoryItem]
}

struct DirectOllamaTagsResponse: Codable, Equatable, Sendable {
    struct Entry: Codable, Equatable, Sendable { let name: String }
    let models: [Entry]
}

struct DirectOllamaChatRequest: Codable, Equatable, Sendable {
    struct Message: Codable, Equatable, Sendable {
        let role: String
        let content: String
    }
    struct Options: Codable, Equatable, Sendable {
        let num_ctx: Int
        let temperature: Double
    }
    let model: String
    let messages: [Message]
    let stream: Bool
    let think: Bool
    let options: Options
}

struct DirectOllamaChatResponse: Codable, Equatable, Sendable {
    struct Message: Codable, Equatable, Sendable {
        let role: String
        let content: String
        let thinking: String?
    }
    let model: String
    let message: Message
}

struct LocalAssistantMessage: Identifiable, Equatable, Sendable {
    let id: UUID
    let role: String
    let content: String
    let model: String?
    let elapsedMs: Int?
    let toolTrace: [LocalToolTrace]
    let isError: Bool
    let createdAt: Date

    init(
        id: UUID = UUID(),
        role: String,
        content: String,
        model: String? = nil,
        elapsedMs: Int? = nil,
        toolTrace: [LocalToolTrace] = [],
        isError: Bool = false,
        createdAt: Date = .now
    ) {
        self.id = id
        self.role = role
        self.content = content
        self.model = model
        self.elapsedMs = elapsedMs
        self.toolTrace = toolTrace
        self.isError = isError
        self.createdAt = createdAt
    }
}

enum LocalAssistantConnectionMode: Equatable, Sendable {
    case unknown
    case mcpHostConnected(LocalMCPHostHealth)
    case directOllamaOnly(models: [String])
    case offline(reason: String)
}

enum LocalAssistantClientError: Error, LocalizedError, Sendable {
    case nonLoopbackEndpoint(String)
    case httpStatus(Int, String)

    var errorDescription: String? {
        switch self {
        case .nonLoopbackEndpoint(let raw):
            "Refused non-loopback endpoint: \(raw). Local AI stays on 127.0.0.1."
        case .httpStatus(let code, let detail):
            "Local AI error (HTTP \(code)): \(detail)"
        }
    }
}

struct LocalMCPHostClient: Sendable {
    let hostURL: URL
    let ollamaURL: URL

    init(
        hostURL: URL = LocalAssistantEndpointPolicy.defaultMCPHostURL,
        ollamaURL: URL = LocalAssistantEndpointPolicy.defaultOllamaURL
    ) throws {
        guard LocalAssistantEndpointPolicy.validatedLoopback(hostURL.absoluteString) != nil else {
            throw LocalAssistantClientError.nonLoopbackEndpoint(hostURL.absoluteString)
        }
        guard LocalAssistantEndpointPolicy.validatedLoopback(ollamaURL.absoluteString) != nil else {
            throw LocalAssistantClientError.nonLoopbackEndpoint(ollamaURL.absoluteString)
        }
        self.hostURL = hostURL
        self.ollamaURL = ollamaURL
    }

    func probe() async -> LocalAssistantConnectionMode {
        // 1. Prefer the local ControlWard MCP Host (Ollama + live MCP tools)
        var req = URLRequest(url: hostURL.appendingPathComponent("v1/health"))
        req.timeoutInterval = 3.0
        if let (data, resp) = try? await URLSession.shared.data(for: req),
           let http = resp as? HTTPURLResponse, http.statusCode == 200,
           let health = try? JSONDecoder().decode(LocalMCPHostHealth.self, from: data) {
            return .mcpHostConnected(health)
        }

        // 2. Fall back to direct local Ollama check so chat still works without the MCP host daemon
        var ollamaReq = URLRequest(url: ollamaURL.appendingPathComponent("api/tags"))
        ollamaReq.timeoutInterval = 3.0
        if let (data, resp) = try? await URLSession.shared.data(for: ollamaReq),
           let http = resp as? HTTPURLResponse, http.statusCode == 200,
           let tags = try? JSONDecoder().decode(DirectOllamaTagsResponse.self, from: data) {
            return .directOllamaOnly(models: tags.models.map(\.name))
        }

        return .offline(reason: "Neither ControlWard MCP Host (127.0.0.1:41920) nor Ollama (127.0.0.1:11434) responded.")
    }

    func sendViaMCPHost(prompt: String, model: String, history: [LocalChatHistoryItem]) async throws -> LocalHostChatResponse {
        var req = URLRequest(url: hostURL.appendingPathComponent("v1/chat"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 300
        let payload = LocalHostChatRequest(prompt: prompt, model: model, history: history)
        req.httpBody = try JSONEncoder().encode(payload)

        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse else {
            throw LocalAssistantClientError.httpStatus(0, "Invalid HTTP response")
        }
        guard (200...299).contains(http.statusCode) else {
            let text = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw LocalAssistantClientError.httpStatus(http.statusCode, String(text.prefix(300)))
        }
        return try JSONDecoder().decode(LocalHostChatResponse.self, from: data)
    }

    func sendDirectToOllama(prompt: String, model: String, installedModels: [String], history: [LocalChatHistoryItem]) async throws -> LocalHostChatResponse {
        let start = Date()
        var req = URLRequest(url: ollamaURL.appendingPathComponent("api/chat"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 300

        var messages: [DirectOllamaChatRequest.Message] = [
            .init(
                role: "system",
                content: "You are ControlWard's native local AI assistant running via Ollama on macOS. Be concise and accurate. Note: MCP tools are offline until ./bin/controlward-mcp-host is running."
            )
        ]
        for h in history.suffix(10) {
            messages.append(.init(role: h.role, content: h.content))
        }
        messages.append(.init(role: "user", content: prompt))

        let resolvedModel = LocalModelSelection.resolveDirectModel(selected: model, installed: installedModels)
        let payload = DirectOllamaChatRequest(
            model: resolvedModel,
            messages: messages,
            stream: false,
            think: false,
            options: .init(num_ctx: 8192, temperature: 0.2)
        )
        req.httpBody = try JSONEncoder().encode(payload)

        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse else {
            throw LocalAssistantClientError.httpStatus(0, "Invalid HTTP response")
        }
        guard (200...299).contains(http.statusCode) else {
            let text = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw LocalAssistantClientError.httpStatus(http.statusCode, String(text.prefix(300)))
        }
        let decoded = try JSONDecoder().decode(DirectOllamaChatResponse.self, from: data)
        let elapsedMs = Int(Date().timeIntervalSince(start) * 1000)
        return LocalHostChatResponse(
            model: decoded.model,
            reply: decoded.message.content.trimmingCharacters(in: .whitespacesAndNewlines),
            thinking: decoded.message.thinking,
            toolTrace: [],
            elapsedMs: elapsedMs
        )
    }
}

@MainActor
final class LocalAssistantStore: ObservableObject {
    @Published var mode: LocalAssistantConnectionMode = .unknown
    @Published var selectedModel: String = LocalModelSelection.auto
    @Published var messages: [LocalAssistantMessage] = []
    @Published var isBusy = false
    @Published var isProbing = false

    private let client: LocalMCPHostClient?

    init() {
        self.client = try? LocalMCPHostClient()
    }

    var installedOllamaModels: [String] {
        switch mode {
        case .mcpHostConnected(let health): health.ollama.models
        case .directOllamaOnly(let models): models
        case .unknown, .offline: []
        }
    }

    var availableModelOptions: [String] {
        [LocalModelSelection.auto] + LocalModelSelection.chatModels(from: installedOllamaModels)
    }

    func refreshStatus() async {
        guard let client else {
            mode = .offline(reason: "Invalid loopback endpoint configuration.")
            return
        }
        isProbing = true
        mode = await client.probe()
        if selectedModel != LocalModelSelection.auto && !availableModelOptions.contains(selectedModel) {
            selectedModel = LocalModelSelection.auto
        }
        isProbing = false
    }

    func clearConversation() {
        messages.removeAll()
    }

    func send(prompt rawPrompt: String) async {
        let prompt = rawPrompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty, !isBusy, let client else { return }

        let priorHistory: [LocalChatHistoryItem] = messages
            .filter { !$0.isError }
            .suffix(10)
            .map { LocalChatHistoryItem(role: $0.role, content: $0.content) }

        messages.append(LocalAssistantMessage(role: "user", content: prompt))
        isBusy = true
        defer { isBusy = false }

        if case .unknown = mode {
            mode = await client.probe()
        }

        do {
            let response: LocalHostChatResponse
            switch mode {
            case .mcpHostConnected:
                response = try await client.sendViaMCPHost(prompt: prompt, model: selectedModel, history: priorHistory)
            case .directOllamaOnly(let models):
                response = try await client.sendDirectToOllama(prompt: prompt, model: selectedModel, installedModels: models, history: priorHistory)
            case .unknown, .offline:
                // Re-probe once in case the user just started Ollama or the MCP host
                let latest = await client.probe()
                mode = latest
                switch latest {
                case .mcpHostConnected:
                    response = try await client.sendViaMCPHost(prompt: prompt, model: selectedModel, history: priorHistory)
                case .directOllamaOnly(let models):
                    response = try await client.sendDirectToOllama(prompt: prompt, model: selectedModel, installedModels: models, history: priorHistory)
                case .offline(let reason):
                    messages.append(LocalAssistantMessage(role: "assistant", content: reason, isError: true))
                    return
                case .unknown:
                    messages.append(LocalAssistantMessage(role: "assistant", content: "Local AI runtime status is unknown.", isError: true))
                    return
                }
            }

            messages.append(
                LocalAssistantMessage(
                    role: "assistant",
                    content: response.reply,
                    model: response.model,
                    elapsedMs: response.elapsedMs,
                    toolTrace: response.toolTrace
                )
            )
        } catch {
            messages.append(
                LocalAssistantMessage(
                    role: "assistant",
                    content: error.localizedDescription,
                    isError: true
                )
            )
        }
    }
}
