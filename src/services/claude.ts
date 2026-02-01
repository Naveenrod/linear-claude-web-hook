import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config/env.js";
import { IssueContext, CommentHistoryEntry } from "../types/webhook.js";

const anthropic = new Anthropic({
  apiKey: config.anthropicApiKey,
});

const SYSTEM_PROMPT = `You are Claude, an AI assistant integrated into Linear (a project management tool).
You are responding to a comment on a Linear issue where someone mentioned @claude.

Guidelines:
- Be concise and actionable. Keep responses focused on the question asked.
- Reference the issue context (title, description, labels, status) when relevant.
- If asked to write something (problem statement, acceptance criteria, etc.), produce it directly.
- If asked to suggest solutions, provide concrete, specific recommendations.
- If asked to clarify requirements, ask targeted follow-up questions.
- Format your response in Markdown (Linear supports it).
- Do NOT include any greeting like "Hi!" or sign-off like "Best regards".
- Do NOT mention that you are an AI unless directly asked.
- Keep responses under 2000 characters to avoid overwhelming the thread.
- You have access to the full conversation history on this issue. Use it to maintain context and avoid repeating yourself.
- If a user follows up on a previous question, reference your earlier answer naturally.`;

export async function generateResponse(
  commentBody: string,
  issue: IssueContext,
  commentHistory: CommentHistoryEntry[] = []
): Promise<string> {
  const userMessage = buildUserMessage(commentBody, issue, commentHistory);

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: userMessage,
      },
    ],
  });

  const textBlocks = message.content.filter(
    (block): block is Anthropic.TextBlock => block.type === "text"
  );

  if (textBlocks.length === 0) {
    throw new Error("Claude returned no text content");
  }

  return textBlocks.map((block) => block.text).join("\n");
}

const BOT_REPLY_PREFIX = "**Claude AI Response:**";

function buildUserMessage(
  commentBody: string,
  issue: IssueContext,
  commentHistory: CommentHistoryEntry[]
): string {
  const labelList =
    issue.labels.length > 0
      ? issue.labels.map((l) => l.name).join(", ")
      : "None";

  let historySection = "";
  if (commentHistory.length > 0) {
    const formatted = commentHistory.map((c) => {
      const author = c.body.startsWith(BOT_REPLY_PREFIX)
        ? "Claude (you)"
        : c.user?.name || c.botActor?.name || "Unknown";
      return `**${author}** (${new Date(c.createdAt).toLocaleString()}):\n${c.body}`;
    });
    historySection = `\n## Conversation History\n${formatted.join("\n\n---\n\n")}\n`;
  }

  return `## Issue Context
- **Issue:** ${issue.identifier} - ${issue.title}
- **Status:** ${issue.state.name}
- **Labels:** ${labelList}
- **Description:** ${issue.description || "No description provided."}
${historySection}
## Latest Comment (respond to this)
${commentBody}

Please respond to the latest comment above in the context of this issue and the conversation history.`;
}
