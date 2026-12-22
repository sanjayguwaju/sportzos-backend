import { Router, Response } from "express";
import { User } from "../../models/User.model";
import { Venue } from "../../models/Venue.model";
import { Booking } from "../../models/Booking.model";
import { Coach } from "../../models/Coach.model";
import { Event } from "../../models/Event.model";
import { Product } from "../../models/Product.model";
import { Order } from "../../models/Order.model";
import { Payment } from "../../models/Payment.model";
import { Refund } from "../../models/Refund.model";
import { Settlement } from "../../models/Settlement.model";
import { AuditLog } from "../../models/AuditLog.model";
import { redis, delCacheByPrefix } from "../../config/redis";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { sendSuccess } from "../../utils/ApiResponse";

const router = Router();

router.use(authenticate);

router.get("/dashboard", async (req: AuthRequest, res: Response) => {
  const isAdmin = req.user!.role === "admin";
  const [
    totalUsers,
    totalVenues,
    pendingVenues,
    totalBookings,
    totalCoaches,
    totalEvents,
    totalProducts,
    totalOrders,
    pendingRefunds,
    pendingSettlements,
    completedPayments,
    recentBookings,
  ] = await Promise.all([
    isAdmin ? User.countDocuments() : Promise.resolve(0),
    Venue.countDocuments({ isActive: true }),
    Venue.countDocuments({ isActive: true, status: "pending" }),
    isAdmin ? Booking.countDocuments() : Booking.countDocuments({ user: req.user!.id }),
    Coach.countDocuments({ isActive: true }),
    Event.countDocuments(),
    Product.countDocuments({ isActive: true }),
    isAdmin ? Order.countDocuments() : Order.countDocuments({ buyer: req.user!.id }),
    isAdmin ? Refund.countDocuments({ status: "pending" }) : Promise.resolve(0),
    isAdmin ? Settlement.countDocuments({ status: "pending" }) : Promise.resolve(0),
    Payment.find(isAdmin ? { status: "completed" } : { user: req.user!.id, status: "completed" }).lean(),
    Booking.find(isAdmin ? {} : { user: req.user!.id })
      .populate("venue", "name city")
      .populate("user", "name")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const totalRevenue = completedPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  return sendSuccess(res, {
    stats: {
      totalUsers,
      totalVenues,
      pendingVenues,
      totalBookings,
      totalCoaches,
      totalEvents,
      totalProducts,
      totalOrders,
      pendingRefunds,
      pendingSettlements,
      totalRevenue,
      redisStatus: redis.status === "ready" ? "connected" : "disconnected",
    },
    recentBookings,
  });
});

router.post("/cache/clear", authorize("manage", "Admin"), async (_req: AuthRequest, res: Response) => {
  await delCacheByPrefix("venues:");
  return sendSuccess(res, { clearedPrefix: "venues:*" }, "Redis venue & slot cache cleared");
});

router.get("/audit-logs", authorize("manage", "Admin"), async (_req: AuthRequest, res: Response) => {
  const logs = await AuditLog.find()
    .populate("actor", "name email role")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return sendSuccess(res, logs);
});

export default router;
