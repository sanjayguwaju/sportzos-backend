import mongoose, { Document, Schema, Types } from "mongoose";

export interface IRefund extends Document {
  refundNumber: string;
  payment: Types.ObjectId;
  requestedBy: Types.ObjectId;
  processedBy?: Types.ObjectId;
  amount: number;
  reason: string;
  status: "pending" | "processing" | "completed" | "failed" | "rejected";
  processedAt?: Date;
}

const refundSchema = new Schema<IRefund>(
  {
    refundNumber: { type: String, required: true, unique: true },
    payment: { type: Schema.Types.ObjectId, ref: "Payment", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    processedBy: { type: Schema.Types.ObjectId, ref: "User" },
    amount: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed", "rejected"],
      default: "pending",
    },
    processedAt: { type: Date },
  },
  { timestamps: true }
);

export const Refund = mongoose.model<IRefund>("Refund", refundSchema);
