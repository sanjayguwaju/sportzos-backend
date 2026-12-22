import mongoose, { Document, Schema, Types } from "mongoose";

export type BookingStatus =
  | "held"
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show"
  | "expired";

export interface IBooking extends Document {
  bookingNumber: string;
  user: Types.ObjectId;
  venue: Types.ObjectId;
  resourceName: string;
  sportType: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  totalAmount: number;
  platformFee: number;
  netAmount: number;
  status: BookingStatus;
  paymentStatus: "unpaid" | "paid" | "refunded";
  holdExpiresAt?: Date;
  cancellationReason?: string;
  cancelledAt?: Date;
  notes?: string;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingNumber: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    venue: { type: Schema.Types.ObjectId, ref: "Venue", required: true },
    resourceName: { type: String, required: true, default: "Main Court" },
    sportType: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    totalAmount: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["held", "pending", "confirmed", "in_progress", "completed", "cancelled", "no_show", "expired"],
      default: "held",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    holdExpiresAt: { type: Date },
    cancellationReason: { type: String },
    cancelledAt: { type: Date },
    notes: { type: String },
  },
  { timestamps: true }
);

bookingSchema.index({ venue: 1, date: 1, startTime: 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });

export const Booking = mongoose.model<IBooking>("Booking", bookingSchema);
