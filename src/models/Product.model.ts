import mongoose, { Document, Schema, Types } from "mongoose";

export interface IProduct extends Document {
  seller: Types.ObjectId;
  name: string;
  description: string;
  category: string;
  sportType: string;
  price: number;
  stock: number;
  brand?: string;
  imageUrl?: string;
  isActive: boolean;
}

const productSchema = new Schema<IProduct>(
  {
    seller: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    sportType: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 10 },
    brand: { type: String, trim: true },
    imageUrl: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Product = mongoose.model<IProduct>("Product", productSchema);
