// Explicit, non-fingerprinting agent classifier (AGENT-1, AGENT-5).
const KNOWN_AGENT_UA = /(mcp-client|antigravity|gemini-cli|claude-desktop|claude-code|cursor|codex|openai|anthropic|atelier-monitor)/i;

export function classifyActor(request, url) {
  const path = url.pathname;
  if (
    path === "/mcp" ||
    path === "/.well-known/mcp.json" ||
    path === "/llms.txt" ||
    path.startsWith("/api/")
  ) {
    return "agent";
  }
  const explicit = (request.headers.get("x-atelier-actor") || "").toLowerCase();
  if (explicit === "agent" || request.headers.get("x-agent-client")) return "agent";
  if (request.headers.get("authorization")?.toLowerCase().startsWith("bearer ")) return "agent";
  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.includes("text/markdown") || (accept.includes("application/json") && !accept.includes("text/html"))) {
    return "agent";
  }
  const ua = request.headers.get("user-agent") || "";
  if (KNOWN_AGENT_UA.test(ua)) return "agent";
  return "human";
}
