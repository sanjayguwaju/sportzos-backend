import mongoose, { Document, Schema, Types } from "mongoose";

export interface IVenueResource {
  _id?: Types.ObjectId;
  name: string;
  sportType: string;
  hourlyRate: number;
  capacity?: number;
  status: "active" | "inactive" | "maintenance";
}

export interface IPricingRule {
  label: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  multiplier: number; // e.g., 1.25 for peak hours
  daysOfWeek: number[]; // 0=Sun..6=Sat (empty = all days)
}

export interface IVenue extends Document {
  owner: Types.ObjectId;
  name: string;
  description?: string;
  sportTypes: string[];
  address: string;
  city: string;
  phone?: string;
  amenities: string[];
  images: string[];
  openTime: string;
  closeTime: string;
  hourlyRate: number;
  resources: IVenueResource[];
  pricingRules: IPricingRule[];
  blockedDates: string[];
  status: "pending" | "approved" | "rejected";
  rating: number;
  isActive: boolean;
}

const venueResourceSchema = new Schema<IVenueResource>(
  {
    name: { type: String, required: true },
    sportType: { type: String, required: true },
    hourlyRate: { type: Number, required: true, min: 0 },
    capacity: { type: Number, default: 10 },
    status: {
      type: String,
      enum: ["active", "inactive", "maintenance"],
      default: "active",
    },
  },
  { _id: true }
);

const venueSchema = new Schema<IVenue>(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    sportTypes: [{ type: String, trim: true }],
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, default: "Kathmandu" },
    phone: { type: String, trim: true },
    amenities: [{ type: String }],
    images: [{ type: String }],
    openTime: { type: String, default: "06:00" },
    closeTime: { type: String, default: "22:00" },
    hourlyRate: { type: Number, required: true, min: 0 },
    resources: [venueResourceSchema],
    pricingRules: [
      {
        label: { type: String, required: true },
        startTime: { type: String, required: true },
        endTime: { type: String, required: true },
        multiplier: { type: Number, required: true, default: 1.2 },
        daysOfWeek: [{ type: Number }],
      },
    ],
    blockedDates: [{ type: String }],
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    rating: { type: Number, default: 4.5, min: 0, max: 5 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Venue = mongoose.model<IVenue>("Venue", venueSchema);
