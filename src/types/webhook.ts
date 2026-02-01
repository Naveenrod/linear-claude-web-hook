export interface WebhookActor {
  id: string;
  type: string;
  name: string;
  email?: string;
}

export interface CommentData {
  id: string;
  body: string;
  issueId: string;
  userId: string;
  parentId?: string;
  createdAt: string;
  updatedAt: string;
  url?: string;
  botActor?: { id: string; name?: string } | null;
}

export interface CommentWebhookPayload {
  action: "create" | "update" | "remove";
  type: "Comment";
  createdAt: string;
  organizationId: string;
  webhookTimestamp: number;
  webhookId: string;
  url: string;
  actor: WebhookActor;
  data: CommentData;
}

export interface IssueContext {
  id: string;
  identifier: string;
  title: string;
  description: string | null;
  state: { name: string };
  labels: { name: string }[];
}

export interface CommentHistoryEntry {
  id: string;
  body: string;
  createdAt: string;
  user: { name: string } | null;
  botActor: { name: string } | null;
}
