import mongoose from "mongoose";
import { env } from "./env";
import logger from "./logger";

export async function connectDatabase(): Promise<void> {
  try {
    await mongoose.connect(env.MONGODB_URI);
    logger.info(`Connected to MongoDB: ${env.MONGODB_URI}`);
  } catch (error) {
    logger.error("MongoDB connection failed:", error);
    throw error;
  }
}
