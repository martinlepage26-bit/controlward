import Foundation

enum LocalAssistantTests {
    static func run() -> Bool {
        var passed = 0
        func check(_ condition: Bool, _ label: String) -> Bool {
            if condition {
                passed += 1
                print("PASS LocalAssistant: \(label)")
                return true
            }
            print("FAIL LocalAssistant: \(label)")
            return false
        }

        var ok = true
        ok = check(
            LocalAssistantEndpointPolicy.validatedLoopback("http://127.0.0.1:41920") != nil &&
            LocalAssistantEndpointPolicy.validatedLoopback("http://localhost:11434") != nil &&
            LocalAssistantEndpointPolicy.validatedLoopback("http://[::1]:11434") != nil,
            "loopback endpoints are accepted"
        ) && ok

        ok = check(
            LocalAssistantEndpointPolicy.validatedLoopback("https://api.openai.com/v1") == nil &&
            LocalAssistantEndpointPolicy.validatedLoopback("http://192.168.1.50:11434") == nil &&
            LocalAssistantEndpointPolicy.validatedLoopback("file:///etc/passwd") == nil,
            "non-loopback and non-HTTP endpoints are refused"
        ) && ok

        let refusedExternal: Bool = {
            do {
                _ = try LocalMCPHostClient(hostURL: URL(string: "https://evil.example.test")!)
                return false
            } catch {
                return true
            }
        }()
        ok = check(refusedExternal, "LocalMCPHostClient refuses non-loopback host URL") && ok

        let healthJSON = """
        {
          "ok": true,
          "service": "controlward-local-mcp-host",
          "bind": "127.0.0.1:41920",
          "ollama": {
            "url": "http://127.0.0.1:11434",
            "reachable": true,
            "error": null,
            "models": ["gpt-oss:20b", "gemma4:e2b", "nomic-embed-text:latest"]
          },
          "mcpServers": [
            {"name": "controlward", "connected": true, "toolCount": 12, "error": null},
            {"name": "project-control", "connected": true, "toolCount": 12, "error": null},
            {"name": "emerauld", "connected": true, "toolCount": 11, "error": null}
          ],
          "totalTools": 35
        }
        """
        let decodedHealth = try? JSONDecoder().decode(LocalMCPHostHealth.self, from: Data(healthJSON.utf8))
        ok = check(
            decodedHealth?.ok == true &&
            decodedHealth?.totalTools == 35 &&
            decodedHealth?.ollama.models.contains("gpt-oss:20b") == true &&
            decodedHealth?.ollama.models.contains("gemma4:e2b") == true,
            "host health payload decodes Ollama models and MCP server counts"
        ) && ok

        let chatJSON = """
        {
          "model": "gpt-oss:20b",
          "reply": "153 leads and 339 open tasks.",
          "thinking": null,
          "toolTrace": [
            {"step": 1, "server": "controlward", "tool": "cw_workspace_summary", "ok": true, "durationMs": 42, "preview": "{}"}
          ],
          "elapsedMs": 1200
        }
        """
        let decodedChat = try? JSONDecoder().decode(LocalHostChatResponse.self, from: Data(chatJSON.utf8))
        ok = check(
            decodedChat?.model == "gpt-oss:20b" &&
            decodedChat?.toolTrace.count == 1 &&
            decodedChat?.toolTrace.first?.tool == "cw_workspace_summary",
            "host chat response decodes reply and tool trace receipts"
        ) && ok

        let filtered = LocalModelSelection.chatModels(from: ["nomic-embed-text:latest", "gemma4:e2b", "qwen3.8:27b", "gpt-oss:20b"])
        ok = check(
            filtered == ["gpt-oss:20b", "qwen3.8:27b", "gemma4:e2b"] &&
            LocalModelSelection.resolveDirectModel(selected: "auto", installed: ["qwen3.8:27b", "nomic-embed-text:latest"]) == "qwen3.8:27b" &&
            LocalModelSelection.resolveDirectModel(selected: "gemma4:e2b", installed: ["qwen3.8:27b"]) == "gemma4:e2b",
            "dynamic local model resolution filters embedding models and adapts to installed Ollama models"
        ) && ok

        print("LocalAssistant tests: \(passed)/6 passed")
        return ok
    }
}
