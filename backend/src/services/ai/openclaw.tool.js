import * as z from "zod";
import { tool } from "langchain";
import { runOpenClawResearch } from "../research/openclaw.service.js";

/**
 * Factory for the `openClawResearch` LangChain tool.
 * Forwards only the sanitized research query to the local OpenClaw Gateway.
 */
export function createOpenClawResearchTool({
  runResearch = runOpenClawResearch,
} = {}) {
  return tool(
    async ({ query }, config) => {
      const result = await runResearch({
        query,
        signal: config?.signal,
      });

      if (!result.ok) {
        return `${result.message} Do not fabricate or guess research results; inform the user that deep browser research could not be completed.`;
      }

      return result.text;
    },
    {
      name: "openClawResearch",
      description: `
        Perform deep, browser-based web research via OpenClaw for complex external research tasks,
        multi-page investigation, or JavaScript-rendered websites where quick search snippets are insufficient.
        Do not use this tool for the user's private PDFs or Knowledge Hub (use searchKnowledgeBase instead).
        Pass only the research query; never include private user details or credentials.
      `,
      schema: z.object({
        query: z
          .string()
          .min(1)
          .describe("The standalone external web research query for the browser agent."),
      }),
    },
  );
}

/**
 * @tool openClawResearch
 * @description Executes browser-based deep web research via the local OpenClaw Gateway.
 */
export const openClawResearch = createOpenClawResearchTool();
