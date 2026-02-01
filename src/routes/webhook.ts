import { Router, Request, Response } from "express";
import { verifyLinearSignature } from "../middleware/verifySignature.js";
import { processCommentWebhook } from "../services/commentProcessor.js";
import { CommentWebhookPayload } from "../types/webhook.js";

const router = Router();

router.post(
  "/webhooks/linear",
  verifyLinearSignature,
  (req: Request, res: Response) => {
    // Respond immediately — Linear requires <5s response
    res.status(200).json({ received: true });

    const payload = (req as any).parsedBody;

    // Only process Comment events
    if (payload.type !== "Comment") {
      return;
    }

    // Process asynchronously after responding
    processCommentWebhook(payload as CommentWebhookPayload).catch((error) => {
      console.error("Error processing webhook:", error);
    });
  }
);

export default router;
