import mongoose, { Document, Schema, Types } from "mongoose";

export interface IPayment extends Document {
  user: Types.ObjectId;
  payee?: Types.ObjectId;
  referenceType: "booking" | "coach_session" | "event" | "order";
  referenceId: Types.ObjectId;
  provider: "esewa" | "khalti" | "bank_transfer" | "cash";
  amount: number;
  platformFee: number;
  netAmount: number;
  transactionId: string;
  idempotencyKey?: string;
  status: "initiated" | "completed" | "failed" | "refunded";
  settled: boolean;
  metadata?: Record<string, unknown>;
}

const paymentSchema = new Schema<IPayment>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    payee: { type: Schema.Types.ObjectId, ref: "User" },
    referenceType: {
      type: String,
      enum: ["booking", "coach_session", "event", "order"],
      required: true,
    },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    provider: {
      type: String,
      enum: ["esewa", "khalti", "bank_transfer", "cash"],
      required: true,
    },
    amount: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, default: 0, min: 0 },
    transactionId: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, sparse: true, unique: true },
    status: {
      type: String,
      enum: ["initiated", "completed", "failed", "refunded"],
      default: "initiated",
    },
    settled: { type: Boolean, default: false },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

export const Payment = mongoose.model<IPayment>("Payment", paymentSchema);
