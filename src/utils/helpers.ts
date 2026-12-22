import crypto from "crypto";
import { Types } from "mongoose";
import { Notification, NotificationType } from "../models/Notification.model";
import { AuditLog } from "../models/AuditLog.model";
import { emitToUser } from "../config/socket";
import { REDIS_CHANNELS, publishEvent } from "../config/redis";

export const PLATFORM_FEE_RATE = 0.05; // 5% platform fee

export function generateRefCode(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export function calculateFeeBreakdown(grossAmount: number) {
  const platformFee = Math.round(grossAmount * PLATFORM_FEE_RATE);
  const netAmount = Math.max(0, grossAmount - platformFee);
  return { platformFee, netAmount };
}

export async function notifyUser(
  userId: string | Types.ObjectId,
  type: NotificationType,
  title: string,
  body: string,
  data?: Record<string, unknown>
) {
  try {
    const doc = await Notification.create({ user: userId, type, title, body, data });
    const published = await publishEvent(REDIS_CHANNELS.NOTIFICATIONS, {
      userId: String(userId),
      notification: doc,
    });
    if (!published) {
      emitToUser(String(userId), "notification:new", doc);
    }
  } catch {
    // Non-blocking notification failure
  }
}

export async function logAudit(params: {
  actor?: string | Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await AuditLog.create(params);
  } catch {
    // Non-blocking audit log failure
  }
}
