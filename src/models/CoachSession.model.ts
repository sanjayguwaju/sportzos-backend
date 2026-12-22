import mongoose, { Document, Schema, Types } from "mongoose";

export interface ICoachSession extends Document {
  coach: Types.ObjectId;
  player: Types.ObjectId;
  sport: string;
  date: string;
  startTime: string;
  endTime: string;
  fee: number;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  paymentStatus: "unpaid" | "paid" | "refunded";
  notes?: string;
}

const coachSessionSchema = new Schema<ICoachSession>(
  {
    coach: { type: Schema.Types.ObjectId, ref: "Coach", required: true },
    player: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sport: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    fee: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "completed", "cancelled"],
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    notes: { type: String },
  },
  { timestamps: true }
);

export const CoachSession = mongoose.model<ICoachSession>("CoachSession", coachSessionSchema);
