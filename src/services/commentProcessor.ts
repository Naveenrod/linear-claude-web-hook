import { CommentWebhookPayload } from "../types/webhook.js";
import { fetchIssue, fetchIssueComments, createComment } from "./linear.js";
import { generateResponse } from "./claude.js";
import { config } from "../config/env.js";

const CLAUDE_MENTION_REGEX = /@claude\b/i;
const BOT_REPLY_PREFIX = "**Claude AI Response:**";
const MAX_COMMENT_LENGTH = 10000;

export async function processCommentWebhook(
  payload: CommentWebhookPayload
): Promise<void> {
  // Guard 1: Only process "create" actions
  if (payload.action !== "create") {
    console.log(`Skipping non-create action: ${payload.action}`);
    return;
  }

  // Guard 2: Skip bot-created comments (OAuth app scenario)
  if (payload.data.botActor != null) {
    console.log("Skipping bot-created comment");
    return;
  }

  // Guard 3: Prevent infinite loops — skip comments that are Claude's own replies
  // This is the primary loop prevention: the bot's replies always start with the prefix
  const commentBody = payload.data.body;
  if (commentBody.startsWith(BOT_REPLY_PREFIX)) {
    console.log("Skipping bot reply comment (loop prevention)");
    return;
  }

  // Guard 4: Check for @claude mention
  if (!CLAUDE_MENTION_REGEX.test(commentBody)) {
    console.log("No @claude mention found, skipping");
    return;
  }

  console.log(
    `Processing @claude mention in comment ${payload.data.id} on issue ${payload.data.issueId}`
  );

  try {
    // Step 1: Fetch full issue context and conversation history
    const [issue, commentHistory] = await Promise.all([
      fetchIssue(payload.data.issueId),
      fetchIssueComments(payload.data.issueId),
    ]);
    console.log(`Fetched issue: ${issue.identifier} - ${issue.title}`);
    console.log(`Fetched ${commentHistory.length} previous comments for context`);

    // Step 2: Generate AI response with conversation history
    const aiResponse = await generateResponse(commentBody, issue, commentHistory);
    console.log(`Generated response (${aiResponse.length} chars)`);

    // Step 3: Format and post reply
    // If the triggering comment is already a reply in a thread, use the same
    // thread root (parentId) — Linear only supports one level of nesting.
    const replyBody = formatReply(aiResponse);
    const threadParent = payload.data.parentId || payload.data.id;
    const result = await createComment(payload.data.issueId, replyBody, threadParent);

    if (result.success) {
      console.log(`Posted reply comment: ${result.commentId}`);
    } else {
      console.error("Failed to post reply comment");
    }
  } catch (error) {
    console.error("Error processing @claude mention:", error);
  }
}

function formatReply(aiResponse: string): string {
  let reply = `**Claude AI Response:**\n\n${aiResponse}`;

  if (reply.length > MAX_COMMENT_LENGTH) {
    reply =
      reply.substring(0, MAX_COMMENT_LENGTH - 50) +
      "\n\n---\n*Response truncated due to length.*";
  }

  return reply;
}
