import mongoose, { Document, Schema, Types } from "mongoose";

export interface ICoach extends Document {
  user: Types.ObjectId;
  bio: string;
  sports: string[];
  experienceYears: number;
  hourlyRate: number;
  city: string;
  certifications: string[];
  availability: string[];
  rating: number;
  isVerified: boolean;
  isActive: boolean;
}

const coachSchema = new Schema<ICoach>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    bio: { type: String, required: true, trim: true },
    sports: [{ type: String, required: true }],
    experienceYears: { type: Number, default: 1, min: 0 },
    hourlyRate: { type: Number, required: true, min: 0 },
    city: { type: String, default: "Kathmandu" },
    certifications: [{ type: String }],
    availability: [{ type: String }],
    rating: { type: Number, default: 4.8, min: 0, max: 5 },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Coach = mongoose.model<ICoach>("Coach", coachSchema);
