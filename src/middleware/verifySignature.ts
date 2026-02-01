import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { config } from "../config/env.js";

export function verifyLinearSignature(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const signature = req.headers["linear-signature"] as string | undefined;

  if (!signature) {
    res.status(401).json({ error: "Missing Linear-Signature header" });
    return;
  }

  const rawBody = req.body as Buffer;
  const expectedSignature = crypto
    .createHmac("sha256", config.linearWebhookSecret)
    .update(rawBody)
    .digest("hex");

  const signatureBuffer = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  (req as any).parsedBody = JSON.parse(rawBody.toString("utf-8"));
  next();
}
