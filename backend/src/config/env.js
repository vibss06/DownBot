import "dotenv/config";

const required = [
  "MONGODB_URI",
  "ACCESS_TOKEN_SECRET",
  "REFRESH_TOKEN_SECRET",
  "GROQ_API_KEY",
];
for (const key of required) {
  if (!process.env[key]?.trim())
    throw new Error(`Missing required environment variable: ${key}`);
}

const nodeEnv = process.env.NODE_ENV || "development";
if (!["development", "test", "production"].includes(nodeEnv)) {
  throw new Error("NODE_ENV must be development, test, or production");
}
const port = Number(process.env.PORT || 5001);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be 1-65535");
if (!/^mongodb(\+srv)?:\/\/\S+$/.test(process.env.MONGODB_URI)) {
  throw new Error("MONGODB_URI must be a MongoDB connection string");
}
for (const key of ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"]) {
  if (process.env[key].length < 32)
    throw new Error(`${key} must contain at least 32 characters`);
}
if (process.env.ACCESS_TOKEN_SECRET === process.env.REFRESH_TOKEN_SECRET) {
  throw new Error("Access and refresh token secrets must be different");
}

const openClawGatewayUrl = process.env.OPENCLAW_GATEWAY_URL?.trim() || "";
if (openClawGatewayUrl) {
  let parsed;
  try {
    parsed = new URL(openClawGatewayUrl);
  } catch {
    throw new Error("OPENCLAW_GATEWAY_URL must be a valid URL");
  }
  const isLoopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (
    parsed.protocol !== "http:" ||
    !isLoopback ||
    parsed.port !== "18789" ||
    parsed.username ||
    parsed.password ||
    (parsed.pathname !== "/" && parsed.pathname !== "") ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      "OPENCLAW_GATEWAY_URL must be http://127.0.0.1:18789 or http://localhost:18789",
    );
  }
}

const parsedOpenClawTimeout = Number(process.env.OPENCLAW_TIMEOUT_MS || 90000);
const openClawTimeoutMs =
  Number.isFinite(parsedOpenClawTimeout) && parsedOpenClawTimeout > 0
    ? parsedOpenClawTimeout
    : 90000;

export const env = Object.freeze({
  nodeEnv,
  port,
  mongoUri: process.env.MONGODB_URI,
  accessTokenSecret: process.env.ACCESS_TOKEN_SECRET,
  refreshTokenSecret: process.env.REFRESH_TOKEN_SECRET,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  TAVILY_URL: process.env.TAVILY_URL,
  COHERE_API_KEY: process.env.COHERE_API_KEY,
  COHERE_EMBED_MODEL: process.env.COHERE_EMBED_MODEL || "embed-v5.0-fast",
  PINECONE_API_KEY: process.env.PINECONE_API_KEY,
  PINECONE_INDEX: process.env.PINECONE_INDEX,
  TAVILY_API_KEY: process.env.TAVILY_API_KEY,
  OPENCLAW_GATEWAY_URL: openClawGatewayUrl,
  OPENCLAW_GATEWAY_TOKEN: process.env.OPENCLAW_GATEWAY_TOKEN?.trim() || "",
  OPENCLAW_AGENT_ID: process.env.OPENCLAW_AGENT_ID?.trim() || "main",
  OPENCLAW_TIMEOUT_MS: openClawTimeoutMs,
});
