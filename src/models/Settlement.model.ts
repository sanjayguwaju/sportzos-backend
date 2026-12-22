import mongoose, { Document, Schema, Types } from "mongoose";

export interface ISettlementItem {
  referenceType: "booking" | "coach_session" | "event" | "order";
  referenceId: Types.ObjectId;
  amount: number;
  platformFee: number;
  netAmount: number;
}

export interface ISettlement extends Document {
  settlementNumber: string;
  payee: Types.ObjectId;
  periodStart: Date;
  periodEnd: Date;
  grossAmount: number;
  platformFee: number;
  netAmount: number;
  items: ISettlementItem[];
  status: "pending" | "processing" | "completed" | "failed";
  transactionReference?: string;
  paidAt?: Date;
}

const settlementItemSchema = new Schema<ISettlementItem>(
  {
    referenceType: {
      type: String,
      enum: ["booking", "coach_session", "event", "order"],
      required: true,
    },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    amount: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, required: true, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const settlementSchema = new Schema<ISettlement>(
  {
    settlementNumber: { type: String, required: true, unique: true },
    payee: { type: Schema.Types.ObjectId, ref: "User", required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    grossAmount: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, required: true, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    items: { type: [settlementItemSchema], default: [] },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
    },
    transactionReference: { type: String },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

export const Settlement = mongoose.model<ISettlement>("Settlement", settlementSchema);
