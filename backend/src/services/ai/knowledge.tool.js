import * as z from "zod";
import { tool } from "langchain";
import { findReadyDocumentsByIdsAndUser } from "../../DAO/document.dao.js";
import { embedQueryText } from "../rag/embedding.service.js";
import { queryUserVectors } from "../rag/pinecone.service.js";

const MONGO_ID_REGEX = /^[a-f\d]{24}$/i;

/**
 * Factory for the `searchKnowledgeBase` LangChain tool.
 * Uses the existing embedding and Pinecone services with user-scoped isolation.
 */
export function createSearchKnowledgeBaseTool({
  findReadyDocuments = findReadyDocumentsByIdsAndUser,
  embedQuery = embedQueryText,
  queryVectors = queryUserVectors,
} = {}) {
  return tool(
    async ({ query, documentIds, topK }, config) => {
      const userId = config?.configurable?.userId;
      if (!userId) {
        return "Unable to search Knowledge Hub: authenticated user context is missing.";
      }

      try {
        const requestedIds = documentIds?.length
          ? documentIds
          : (config?.configurable?.documentIds ?? []);

        let scopedIds = [];
        if (requestedIds.length > 0) {
          const validIds = requestedIds.filter(
            (id) => typeof id === "string" && MONGO_ID_REGEX.test(id),
          );
          if (validIds.length === 0) {
            return "No valid document IDs were provided for filtering.";
          }

          const ownedDocs = await findReadyDocuments(validIds, userId);
          scopedIds = ownedDocs.map((doc) => String(doc._id));
          if (scopedIds.length === 0) {
            return "No accessible ready documents matched the requested document IDs.";
          }
        }

        const queryVector = await embedQuery(query);
        const matches = await queryVectors({
          userId: String(userId),
          queryVector,
          topK: topK ?? 5,
          documentIds: scopedIds,
        });

        if (!matches || matches.length === 0) {
          return "No relevant passages were found in your Knowledge Hub for this query.";
        }

        return matches
          .map((match, idx) => {
            const filename = match.metadata?.filename || "Unknown document";
            const page = match.metadata?.pageNumber ?? "N/A";
            const score = typeof match.score === "number" ? match.score.toFixed(3) : "N/A";
            const content = match.metadata?.content || "";
            return `[Source ${idx + 1}] File: ${filename} | Page: ${page} | Relevance: ${score}\n${content}`;
          })
          .join("\n\n---\n\n");
      } catch (error) {
        console.error("Knowledge base retrieval failed:", error.message);
        return "Knowledge base search is temporarily unavailable. Please try again later.";
      }
    },
    {
      name: "searchKnowledgeBase",
      description: `
        Search the user's private PDF Knowledge Hub for relevant passages.
        Use this tool when the user asks questions about their uploaded PDFs, documents, notes, or Knowledge Hub.
        Do not use Tavily web search as a substitute for the user's private documents.
      `,
      schema: z.object({
        query: z.string().min(1).describe("The semantic search query to look up in the user's uploaded PDFs."),
        documentIds: z
          .array(z.string())
          .optional()
          .describe("Optional list of document IDs to restrict the search to specific uploaded PDFs."),
        topK: z
          .number()
          .int()
          .min(1)
          .max(15)
          .optional()
          .describe("Maximum number of relevant chunks to retrieve (default 5)."),
      }),
    },
  );
}

/**
 * @tool searchKnowledgeBase
 * @description Searches the authenticated user's uploaded PDFs in Pinecone.
 */
export const searchKnowledgeBase = createSearchKnowledgeBaseTool();
