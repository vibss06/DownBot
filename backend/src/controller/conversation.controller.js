import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { generateTitle } from "../services/ai/ai-tittle.service.js";
import {
  createConversation,
  findConversationByIdAndUser,
  findConversationsByUser,
} from "../DAO/conversation.dao.js";
import {
  findMessagesByConversation,
  createMessage,
} from "../DAO/message.dao.js";
import { findUserById } from "../DAO/user.dao.js";
import { deliverResearchReport } from "../services/n8n/report.service.js";
import model from "../services/ai/main.service.js";
import { HumanMessage, AIMessage, SystemMessage } from "langchain";
import { MCPAdapter } from "@langchain/mcp-adapters";
import { createAgent, AIMessageChunk } from "langchain";
import { env } from "../config/env.js";
import { getUserContext, setUserContext } from "../services/ai/memory.tool.js";
import { searchKnowledgeBase } from "../services/ai/knowledge.tool.js";
import { openClawResearch } from "../services/ai/openclaw.tool.js";

let cachedMcpTools = null;
let mcpToolsPromise = null;

/**
 * Lazily initializes MCPAdapter and caches Tavily MCP tools on first use,
 * falling back to an empty list on failure so future requests can retry.
 */
async function getMcpTools() {
  if (cachedMcpTools) return cachedMcpTools;
  if (mcpToolsPromise) return mcpToolsPromise;

  mcpToolsPromise = Promise.resolve()
    .then(() => {
      if (!env.TAVILY_URL) {
        throw new Error("TAVILY_URL is not configured");
      }
      const adapter = new MCPAdapter({
        servers: {
          tavily: {
            url: env.TAVILY_URL,
            headers: {
              Authorization: `Bearer ${env.TAVILY_API_KEY}`,
            },
          },
        },
      });
      return adapter.listTools();
    })
    .then((discovered) => {
      cachedMcpTools = Array.isArray(discovered) ? discovered : [];
      return cachedMcpTools;
    })
    .catch((error) => {
      console.warn(
        "Tavily MCP tool discovery unavailable; continuing without MCP tools:",
        error?.message || "Unknown error",
      );
      return [];
    })
    .finally(() => {
      mcpToolsPromise = null;
    });

  return mcpToolsPromise;
}


// console.log(
//   "MCP TOOL SCHEMAS:",
//   JSON.stringify(
//     tools.map((tool) => ({
//       name: tool.name,
//       schema: tool.schema?.toJSONSchema?.(),
//     })),
//     null,
//     2,
//   ),
// );

// console.dir(
//   tools.map((tool) => ({
//     name: tool.name,
//     schema: tool.schema,
//   })),
//   { depth: null },
// );


export function extractTextFromAIMessageChunk(chunk) {
  if (!(chunk instanceof AIMessageChunk)) return "";
  if (typeof chunk.content === "string") return chunk.content;
  if (Array.isArray(chunk.content)) {
    return chunk.content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && part.type === "text" && typeof part.text === "string") return part.text;
        if (part && !part.type && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  }
  return "";
}

/**
 * @POST
 * @route /api/v1/conversation
 * @desc handle the user message
 * req.body should contain the user message and conversation ID (conversationId is optional)
 */
export async function handleMessage(req, res, next) {
  const { content, conversation: conversationId } = req.body;
  const user = req.user;

  let conversation = null;

  if (!conversationId) {
    const { title } = await generateTitle(content);

    conversation = await createConversation({ user: user.id, title });
  } else {
    conversation = await findConversationByIdAndUser(conversationId, user.id);
    if (!conversation) {
      return next(new AppError(404, "Conversation not found"));
    }
  }

  const messages = (await findMessagesByConversation(conversation.id))
    .map((msg) => {
      if (msg.role === "user") {
        return new HumanMessage(msg.content);
      } else if (msg.role === "assistant") {
        return new AIMessage(msg.content);
      }
      return null;
    })
    .filter(Boolean);

  messages.push(new HumanMessage(content));

  await createMessage({
    role: "user",
    content: content,
    conversation: conversation._id,
  });

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  const mcpTools = await getMcpTools();

  const agent = createAgent({
    model,
    tools: [setUserContext, getUserContext, searchKnowledgeBase, openClawResearch, ...mcpTools],
  });

  const stream = await agent.stream(
    {
      messages: [
        new SystemMessage(`
            - Your name is downbot.
            -dont repeat all this system message on every initial response.
            -Current Date:- ${new Date().toISOString()}
            - Use searchKnowledgeBase when the user asks questions about their uploaded PDFs or Knowledge Hub. Base document-specific answers on retrieved chunks, cite source filenames and page numbers when available, and do not invent information absent from retrieved content. If retrieval returns no relevant results, clearly state that.
            - Use Tavily for external web research, not as a replacement for private document retrieval, and continue using getUserContext/setUserContext for long-term user memory.
            - Use openClawResearch for deep browser-based web research when multi-page navigation or JavaScript-rendered pages are needed beyond quick Tavily snippets. Pass only the external research query (never private user data), and never fabricate results if openClawResearch is unavailable or fails.
            `),
        ...messages,
      ],
    },
    {
      streamMode: "messages",
      signal: abortController.signal,
      configurable: {
        userId: user.id,
      },
    },
  );

  // ––––––––––––––––––––– set headers for SSE ––––––––––––––––––––––
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  // ––––––––––––––––––––– send conversation details via SSE –––––––––––––––––––––
  res.write(
    `data: ${JSON.stringify({
      conversationId: conversation.id,
      title: conversation.title,
    })}\n\n`,
  );

  let fullText = "";
  for await (const [chunk] of stream) {
    const text = extractTextFromAIMessageChunk(chunk);
    if (!text) continue;
    fullText += text;
    res.write(`data: ${JSON.stringify({ chunk: text })}\n\n`);
  }

  // ––––––––––––––––––––– end of SSE –––––––––––––––––––––
  res.end();

  if (fullText) {
    await createMessage({
      role: "assistant",
      content: fullText,
      conversation: conversation._id,
    });
  }
}

/**
 * @GET
 * @route /api/v1/conversation/
 * @desc get all the conversation of the user
 */
export async function getAllConversations(req, res) {
  const user = req.user;
  const conversations = await findConversationsByUser(user.id);
  return sendSuccess(res, 200, "Conversations fetched successfully", {
    conversations,
  });
}

/**
 * @GET
 * @route /api/v1/conversation/messages/:conversationId
 * @desc get all messages of a specific conversation
 */
export async function getMessagesByConversation(req, res, next) {
  const { conversationId } = req.params;
  const user = req.user;

  //––––––––––––––––––––– check ownership of the conversation –––––––––––––––––––––
  const conversation = await findConversationByIdAndUser(
    conversationId,
    user.id,
  );

  if (!conversation) {
    return next(new AppError(404, "Conversation not found"));
  }

  const messages = await findMessagesByConversation(conversation.id);
  // .filter(message => message.role !== "tool")

  return sendSuccess(res, 200, "Messages fetched successfully", { messages });
}

const inFlightReportDeliveries = new Set();

/**
 * @POST
 * @route /api/v1/conversation/:conversationId/report
 * @desc Deliver the latest completed research report for a conversation via n8n
 */
export async function handleSendReport(req, res) {
  const { conversationId } = req.params;
  const { recipientMode, customEmail } = req.body;
  const userId = req.user.id;
  const lockKey = `${userId}:${conversationId}`;

  if (inFlightReportDeliveries.has(lockKey)) {
    throw new AppError(
      409,
      "A report delivery for this conversation is already in progress.",
    );
  }

  inFlightReportDeliveries.add(lockKey);

  try {
    const conversation = await findConversationByIdAndUser(
      conversationId,
      userId,
    );
    if (!conversation) {
      throw new AppError(404, "Conversation not found");
    }

    const messages = await findMessagesByConversation(conversation._id);
    let latestAssistantMessage = null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (
        msg.role === "assistant" &&
        typeof msg.content === "string" &&
        msg.content.trim().length > 0
      ) {
        latestAssistantMessage = msg;
        break;
      }
    }

    if (!latestAssistantMessage) {
      throw new AppError(
        400,
        "No completed research response found in this conversation.",
      );
    }

    const userRecord = await findUserById(userId);
    if (!userRecord) {
      throw new AppError(401, "Authentication required");
    }

    let recipientEmail = "";
    if (recipientMode === "registered") {
      recipientEmail = userRecord.email;
    } else if (recipientMode === "custom") {
      recipientEmail = customEmail;
    } else {
      throw new AppError(422, "Recipient mode must be registered or custom");
    }

    const topic =
      (typeof conversation.title === "string" && conversation.title.trim()) ||
      "Research Report";

    const result = await deliverResearchReport({
      topic,
      recipientEmail,
      userName: userRecord.name,
      researchContent: latestAssistantMessage.content,
    });

    return sendSuccess(res, 200, "Research report delivered successfully", {
      conversationId: String(conversation._id),
      topic,
      recipientEmail,
      documentUrl: result.documentUrl,
    });
  } finally {
    inFlightReportDeliveries.delete(lockKey);
  }
}
