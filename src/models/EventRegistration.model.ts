import mongoose, { Document, Schema, Types } from "mongoose";

export interface IEventRegistration extends Document {
  event: Types.ObjectId;
  user: Types.ObjectId;
  teamName?: string;
  ticketCode: string;
  amountPaid: number;
  status: "registered" | "checked_in" | "cancelled";
  paymentStatus: "unpaid" | "paid" | "refunded";
  checkedInAt?: Date;
}

const eventRegistrationSchema = new Schema<IEventRegistration>(
  {
    event: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    teamName: { type: String, trim: true },
    ticketCode: { type: String, required: true, unique: true },
    amountPaid: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["registered", "checked_in", "cancelled"],
      default: "registered",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    checkedInAt: { type: Date },
  },
  { timestamps: true }
);

export const EventRegistration = mongoose.model<IEventRegistration>(
  "EventRegistration",
  eventRegistrationSchema
);
