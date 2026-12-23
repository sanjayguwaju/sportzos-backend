import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import compression from "compression";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { apiReference } from "@scalar/express-api-reference";
import openapiSpec from "./docs/openapi.json";
import { env } from "./config/env";
import { redis } from "./config/redis";
import logger from "./config/logger";
import { GlobalExceptionHandler } from "./middleware/error.middleware";

import authRoutes from "./modules/auth/auth.routes";
import userRoutes from "./modules/users/users.routes";
import venueRoutes from "./modules/venues/venues.routes";
import bookingRoutes from "./modules/bookings/bookings.routes";
import coachRoutes from "./modules/coaches/coaches.routes";
import eventRoutes from "./modules/events/events.routes";
import marketplaceRoutes from "./modules/marketplace/marketplace.routes";
import path from "path";
import paymentRoutes from "./modules/payments/payments.routes";
import notificationRoutes from "./modules/notifications/notifications.routes";
import reviewRoutes from "./modules/reviews/reviews.routes";
import uploadRoutes from "./modules/uploads/uploads.routes";
import adminRoutes from "./modules/admin/admin.routes";

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "script-src": ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
        "img-src": ["'self'", "data:", "https://cdn.jsdelivr.net", "https://validator.swagger.io"],
      },
    },
  })
);
app.use(cors({ origin: env.ALLOWED_ORIGINS, credentials: true }));
app.use(compression());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/uploads", express.static(path.resolve(process.cwd(), "public/uploads")));
app.use(morgan("dev", { stream: { write: (msg) => logger.info(msg.trim()) } }));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.get("/health", (_req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? "connected" : "disconnected";
  const redisStatus = redis.status === "ready" ? "connected" : "disconnected";
  const isHealthy = dbStatus === "connected" && redisStatus === "connected";
  res.json({
    status: isHealthy ? "ok" : "degraded",
    service: "sportzos-api",
    timestamp: new Date().toISOString(),
    database: dbStatus,
    redis: redisStatus,
  });
});

const v1 = express.Router();
v1.use("/auth", authRoutes);
v1.use("/users", userRoutes);
v1.use("/venues", venueRoutes);
v1.use("/bookings", bookingRoutes);
v1.use("/coaches", coachRoutes);
v1.use("/events", eventRoutes);
v1.use("/marketplace", marketplaceRoutes);
v1.use("/payments", paymentRoutes);
v1.use("/notifications", notificationRoutes);
v1.use("/reviews", reviewRoutes);
v1.use("/uploads", uploadRoutes);
v1.use("/admin", adminRoutes);

app.use("/api/v1", v1);

app.use(
  "/reference",
  apiReference({
    theme: "purple",
    content: openapiSpec,
  })
);

app.use((_req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use(GlobalExceptionHandler);

export default app;
