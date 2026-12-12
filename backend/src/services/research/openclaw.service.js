import { env } from "../../config/env.js";

const ALLOWED_GATEWAY_HOSTS = new Set(["127.0.0.1", "localhost"]);
const ALLOWED_GATEWAY_PORT = "18789";

function validateGatewayUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== "http:" ||
    !ALLOWED_GATEWAY_HOSTS.has(parsed.hostname) ||
    parsed.port !== ALLOWED_GATEWAY_PORT ||
    parsed.username ||
    parsed.password ||
    (parsed.pathname !== "/" && parsed.pathname !== "") ||
    parsed.search ||
    parsed.hash
  ) {
    return null;
  }

  return `${parsed.protocol}//${parsed.hostname}:${parsed.port}/v1/responses`;
}

function extractOutputText(payload) {
  if (!payload || !Array.isArray(payload.output)) return "";

  const parts = [];
  for (const item of payload.output) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const block of item.content) {
      if (
        block?.type === "output_text" &&
        typeof block.text === "string" &&
        block.text.trim()
      ) {
        parts.push(block.text.trim());
      }
    }
  }
  return parts.join("\n\n").trim();
}

/**
 * Executes a stateless deep research query against the local OpenClaw Gateway
 * OpenResponses endpoint (`POST /v1/responses`).
 *
 * @param {object} options
 * @param {string} options.query - Sanitized research query.
 * @param {string} [options.gatewayUrl]
 * @param {string} [options.gatewayToken]
 * @param {string} [options.agentId]
 * @param {number} [options.timeoutMs]
 * @param {AbortSignal} [options.signal]
 * @param {typeof fetch} [options.fetchImpl]
 * @returns {Promise<{ ok: boolean, text?: string, message?: string }>}
 */
export async function runOpenClawResearch({
  query,
  gatewayUrl = env.OPENCLAW_GATEWAY_URL,
  gatewayToken = env.OPENCLAW_GATEWAY_TOKEN,
  agentId = env.OPENCLAW_AGENT_ID,
  timeoutMs = env.OPENCLAW_TIMEOUT_MS,
  signal,
  fetchImpl = fetch,
}) {
  const trimmedQuery = typeof query === "string" ? query.trim() : "";
  if (!trimmedQuery) {
    return { ok: false, message: "Research query cannot be empty." };
  }

  if (!gatewayUrl || !gatewayToken) {
    return {
      ok: false,
      message: "OpenClaw deep research is not configured on this server.",
    };
  }

  const endpoint = validateGatewayUrl(gatewayUrl);
  if (!endpoint) {
    return {
      ok: false,
      message:
        "OpenClaw Gateway URL is invalid; only local loopback port 18789 is permitted.",
    };
  }

  const resolvedAgentId = (agentId || "main").trim();
  const effectiveTimeout =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 90000;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      return { ok: false, message: "OpenClaw deep research was cancelled." };
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, effectiveTimeout);

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${gatewayToken}`,
        "Content-Type": "application/json",
        "x-openclaw-agent-id": resolvedAgentId,
      },
      body: JSON.stringify({
        model: "openclaw",
        input: trimmedQuery,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text();

      console.error("[OpenClaw Research Error]", {
        status: response.status,
        body: errorBody,
      });

      return {
        ok: false,
        message: `OpenClaw deep research failed (${response.status}): ${errorBody.slice(0, 1000)}`,
      };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return {
        ok: false,
        message: "OpenClaw Gateway returned an invalid JSON response.",
      };
    }

    if (data?.status && data.status !== "completed") {
      return {
        ok: false,
        message: `OpenClaw deep research did not complete (status: ${data.status}).`,
      };
    }

    const text = extractOutputText(data);
    if (!text) {
      return {
        ok: false,
        message: "OpenClaw deep research returned no output.",
      };
    }

    return { ok: true, text };
  } catch (error) {
    if (error?.name === "AbortError" || controller.signal.aborted) {
      return {
        ok: false,
        message: timedOut
          ? "OpenClaw deep research timed out before completing."
          : "OpenClaw deep research was cancelled.",
      };
    }
    return {
      ok: false,
      message: "OpenClaw deep research is temporarily unavailable.",
    };
  } finally {
    clearTimeout(timeoutHandle);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}
