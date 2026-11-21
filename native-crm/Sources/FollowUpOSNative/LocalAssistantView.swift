import SwiftUI

struct LocalAssistantView: View {
    @EnvironmentObject private var assistant: LocalAssistantStore
    @State private var draft = ""

    private let quickPrompts: [(title: String, prompt: String)] = [
        ("Workspace pulse", "Call cw_workspace_summary and summarize lead count, open tasks, and unresolved security findings."),
        ("System health", "Call cw_health and pc_health, then report the live status of ControlWard Edge and Project Control."),
        ("EMERAULD context", "Use vault_graph and vault_session_state to summarize current EMERAULD vault status and active priorities."),
        ("High-severity findings", "Call cw_workspace_read on exposureFindings with resolved=false and severity=high, then list the top items."),
    ]

    var body: some View {
        VStack(spacing: 0) {
            headerBar
            Divider().overlay(CRMTheme.border)
            statusStrip
            Divider().overlay(CRMTheme.border)
            conversationBody
            Divider().overlay(CRMTheme.border)
            composerBar
        }
        .background(CWPalette.canvas)
        .task {
            if case .unknown = assistant.mode {
                await assistant.refreshStatus()
            }
        }
    }

    private var headerBar: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Local AI")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(CRMTheme.ink)
                Text("On-device Ollama models with ControlWard, Project Control, and EMERAULD MCP tools.")
                    .font(.callout)
                    .foregroundStyle(CRMTheme.slate)
            }
            Spacer()
            Picker("Model", selection: $assistant.selectedModel) {
                ForEach(assistant.availableModelOptions, id: \.self) { modelID in
                    Text(LocalModelSelection.displayLabel(for: modelID)).tag(modelID)
                }
            }
            .pickerStyle(.menu)
            .frame(width: 245)

            Button {
                Task { await assistant.refreshStatus() }
            } label: {
                Label(assistant.isProbing ? "Checking…" : "Check status", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.bordered)
            .disabled(assistant.isProbing)
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 16)
        .background(CWPalette.card)
    }

    private var statusStrip: some View {
        HStack(spacing: 12) {
            switch assistant.mode {
            case .unknown:
                statusBadge(title: "Checking local runtime…", color: CRMTheme.slate, symbol: "ellipsis.circle")
            case .mcpHostConnected(let health):
                let connected = health.mcpServers.filter(\.connected).count
                statusBadge(
                    title: health.ollama.reachable ? "Ollama: \(health.ollama.models.count) local models" : "Ollama offline",
                    color: health.ollama.reachable ? CRMTheme.moss : CRMTheme.rust,
                    symbol: "cpu"
                )
                statusBadge(
                    title: "MCP Host: \(connected)/\(health.mcpServers.count) servers · \(health.totalTools) tools",
                    color: connected > 0 ? CRMTheme.steel : CRMTheme.rust,
                    symbol: "point.3.connected.trianglepath.dotted"
                )
                ForEach(health.mcpServers) { srv in
                    Text("\(srv.name) (\(srv.toolCount))")
                        .font(.caption.monospaced())
                        .foregroundStyle(srv.connected ? CRMTheme.ink : CRMTheme.rust)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(CWPalette.card, in: Capsule())
                        .overlay(Capsule().stroke(CRMTheme.border, lineWidth: 1))
                }
            case .directOllamaOnly(let models):
                statusBadge(
                    title: "Ollama connected (\(models.count) models)",
                    color: CRMTheme.moss,
                    symbol: "cpu"
                )
                statusBadge(
                    title: "MCP Host offline — run ./bin/controlward-mcp-host to enable 35 MCP tools",
                    color: CRMTheme.amberDark,
                    symbol: "exclamationmark.triangle"
                )
            case .offline(let reason):
                statusBadge(title: "Offline: \(reason)", color: CRMTheme.rust, symbol: "xmark.octagon")
            }
            Spacer()
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 10)
        .background(CRMTheme.paper)
    }

    private func statusBadge(title: String, color: Color, symbol: String) -> some View {
        Label(title, systemImage: symbol)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(color.opacity(0.10), in: Capsule())
    }

    private var conversationBody: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if assistant.messages.isEmpty {
                        emptyState
                    } else {
                        ForEach(assistant.messages) { msg in
                            messageRow(msg)
                                .id(msg.id)
                        }
                        if assistant.isBusy {
                            HStack(spacing: 10) {
                                ProgressView().controlSize(.small)
                                Text("Running local inference on \(LocalModelSelection.displayLabel(for: assistant.selectedModel))…")
                                    .font(.callout)
                                    .foregroundStyle(CRMTheme.slate)
                            }
                            .padding(14)
                            .crmCard()
                            .id("busy-indicator")
                        }
                    }
                }
                .padding(22)
                .frame(maxWidth: 920, alignment: .leading)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .onChange(of: assistant.messages.count) { _, _ in
                if let last = assistant.messages.last {
                    proxy.scrollTo(last.id, anchor: .bottom)
                }
            }
        }
    }

    private var emptyState: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Native local orchestration")
                .font(.headline)
                .foregroundStyle(CRMTheme.ink)
            Text("Prompts stay on 127.0.0.1. Outbound sends and destructive actions remain gated behind explicit owner approval.")
                .font(.callout)
                .foregroundStyle(CRMTheme.slate)

            LazyVGrid(columns: [GridItem(.adaptive(minimum: 220), spacing: 10)], spacing: 10) {
                ForEach(quickPrompts, id: \.title) { item in
                    Button {
                        Task { await assistant.send(prompt: item.prompt) }
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.title)
                                .font(.callout.weight(.semibold))
                                .foregroundStyle(CRMTheme.ink)
                            Text(item.prompt)
                                .font(.caption)
                                .foregroundStyle(CRMTheme.slate)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(CWPalette.card, in: RoundedRectangle(cornerRadius: 9))
                        .overlay(RoundedRectangle(cornerRadius: 9).stroke(CRMTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .disabled(assistant.isBusy)
                }
            }
        }
        .crmCard()
    }

    private func messageRow(_ msg: LocalAssistantMessage) -> some View {
        let isUser = msg.role == "user"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(isUser ? "Martin" : (msg.model ?? "Local AI"))
                    .font(.caption.weight(.bold))
                    .foregroundStyle(isUser ? CRMTheme.amberDark : (msg.isError ? CRMTheme.rust : CRMTheme.steel))
                if let ms = msg.elapsedMs {
                    Text(String(format: "%.1fs", Double(ms) / 1000.0))
                        .font(.caption2.monospaced())
                        .foregroundStyle(CRMTheme.slate)
                }
                if !msg.toolTrace.isEmpty {
                    Text("\(msg.toolTrace.count) tool call\(msg.toolTrace.count == 1 ? "" : "s")")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(CRMTheme.moss)
                }
                Spacer()
            }

            Text(msg.content)
                .font(.body)
                .foregroundStyle(msg.isError ? CRMTheme.rust : CRMTheme.ink)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)

            if !msg.toolTrace.isEmpty {
                DisclosureGroup("Tool trace receipts (\(msg.toolTrace.count))") {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(msg.toolTrace) { trace in
                            HStack(alignment: .top, spacing: 8) {
                                Image(systemName: trace.ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                                    .foregroundStyle(trace.ok ? CRMTheme.moss : CRMTheme.rust)
                                    .font(.caption)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(trace.server).\(trace.tool) · \(trace.durationMs)ms")
                                        .font(.caption.monospaced().weight(.semibold))
                                        .foregroundStyle(CRMTheme.ink)
                                    Text(trace.preview)
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(CRMTheme.slate)
                                        .lineLimit(3)
                                }
                            }
                        }
                    }
                    .padding(.top, 6)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(CRMTheme.slate)
            }
        }
        .padding(14)
        .background(isUser ? CRMTheme.paper : CWPalette.card, in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(msg.isError ? CRMTheme.rust.opacity(0.45) : CRMTheme.border, lineWidth: 1)
        )
    }

    private var composerBar: some View {
        HStack(spacing: 10) {
            TextField("Ask your local Ollama model across ControlWard, Project Control, and EMERAULD…", text: $draft)
                .textFieldStyle(.roundedBorder)
                .disabled(assistant.isBusy)
                .onSubmit { submitDraft() }

            if !assistant.messages.isEmpty {
                Button("Clear") { assistant.clearConversation() }
                    .buttonStyle(.bordered)
                    .disabled(assistant.isBusy)
            }

            Button("Run") { submitDraft() }
                .buttonStyle(.borderedProminent)
                .disabled(assistant.isBusy || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 14)
        .background(CWPalette.card)
    }

    private func submitDraft() {
        let text = draft
        draft = ""
        Task { await assistant.send(prompt: text) }
    }
}
