import mongoose, { Document, Schema, Types } from "mongoose";

export type NotificationType =
  | "booking_confirmed"
  | "booking_cancelled"
  | "payment_received"
  | "refund_processed"
  | "session_scheduled"
  | "order_confirmed"
  | "ticket_confirmed"
  | "settlement_ready"
  | "verification_approved"
  | "system_announcement";

export interface INotification extends Document {
  user: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  readAt?: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: {
      type: String,
      enum: [
        "booking_confirmed",
        "booking_cancelled",
        "payment_received",
        "refund_processed",
        "session_scheduled",
        "order_confirmed",
        "ticket_confirmed",
        "settlement_ready",
        "verification_approved",
        "system_announcement",
      ],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    data: { type: Schema.Types.Mixed },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date },
  },
  { timestamps: true }
);

export const Notification = mongoose.model<INotification>("Notification", notificationSchema);
