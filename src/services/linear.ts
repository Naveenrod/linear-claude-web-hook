import { config } from "../config/env.js";
import { IssueContext, CommentHistoryEntry } from "../types/webhook.js";

const LINEAR_API_URL = "https://api.linear.app/graphql";

async function linearGraphQL<T>(
  query: string,
  variables?: Record<string, unknown>
): Promise<T> {
  const response = await fetch(LINEAR_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: config.linearApiKey,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(
      `Linear API error: ${response.status} ${response.statusText}`
    );
  }

  const json = (await response.json()) as {
    data?: T;
    errors?: { message: string }[];
  };

  if (json.errors?.length) {
    throw new Error(
      `Linear GraphQL errors: ${json.errors.map((e) => e.message).join(", ")}`
    );
  }

  return json.data as T;
}

export async function fetchIssue(issueId: string): Promise<IssueContext> {
  const query = `
    query GetIssue($id: String!) {
      issue(id: $id) {
        id
        identifier
        title
        description
        state {
          name
        }
        labels {
          nodes {
            name
          }
        }
      }
    }
  `;

  const data = await linearGraphQL<{
    issue: {
      id: string;
      identifier: string;
      title: string;
      description: string | null;
      state: { name: string };
      labels: { nodes: { name: string }[] };
    };
  }>(query, { id: issueId });

  return {
    id: data.issue.id,
    identifier: data.issue.identifier,
    title: data.issue.title,
    description: data.issue.description,
    state: data.issue.state,
    labels: data.issue.labels.nodes,
  };
}

export async function fetchIssueComments(
  issueId: string
): Promise<CommentHistoryEntry[]> {
  const query = `
    query GetIssueComments($id: String!) {
      issue(id: $id) {
        comments(first: 50) {
          nodes {
            id
            body
            createdAt
            user {
              name
            }
            botActor {
              name
            }
          }
        }
      }
    }
  `;

  const data = await linearGraphQL<{
    issue: {
      comments: {
        nodes: CommentHistoryEntry[];
      };
    };
  }>(query, { id: issueId });

  return data.issue.comments.nodes.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export async function createComment(
  issueId: string,
  body: string,
  parentId?: string
): Promise<{ success: boolean; commentId?: string }> {
  const query = `
    mutation CreateComment($input: CommentCreateInput!) {
      commentCreate(input: $input) {
        success
        comment {
          id
        }
      }
    }
  `;

  const input: Record<string, string> = { issueId, body };
  if (parentId) {
    input.parentId = parentId;
  }

  const data = await linearGraphQL<{
    commentCreate: {
      success: boolean;
      comment: { id: string } | null;
    };
  }>(query, { input });

  return {
    success: data.commentCreate.success,
    commentId: data.commentCreate.comment?.id,
  };
}
