import mongoose, { Document, Schema, Types } from "mongoose";

export interface IEvent extends Document {
  organizer: Types.ObjectId;
  title: string;
  description: string;
  sportType: string;
  venueName: string;
  city: string;
  startDate: Date;
  endDate: Date;
  registrationDeadline: Date;
  ticketPrice: number;
  maxParticipants: number;
  registeredCount: number;
  prizePool?: string;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  bannerUrl?: string;
}

const eventSchema = new Schema<IEvent>(
  {
    organizer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    sportType: { type: String, required: true },
    venueName: { type: String, required: true },
    city: { type: String, default: "Kathmandu" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    registrationDeadline: { type: Date, required: true },
    ticketPrice: { type: Number, required: true, min: 0 },
    maxParticipants: { type: Number, required: true, min: 1 },
    registeredCount: { type: Number, default: 0, min: 0 },
    prizePool: { type: String },
    status: {
      type: String,
      enum: ["upcoming", "ongoing", "completed", "cancelled"],
      default: "upcoming",
    },
    bannerUrl: { type: String },
  },
  { timestamps: true }
);

export const Event = mongoose.model<IEvent>("Event", eventSchema);
