import { Router, Response } from "express";
import { body } from "express-validator";
import { Booking } from "../../models/Booking.model";
import { Venue } from "../../models/Venue.model";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { calculateFeeBreakdown, generateRefCode, logAudit, notifyUser } from "../../utils/helpers";
import {
  REDIS_CHANNELS,
  acquireSlotLock,
  clearSlotHold,
  delCacheByPrefix,
  hasActiveSlotHold,
  publishEvent,
  releaseSlotLock,
  setSlotHold,
} from "../../config/redis";
import { emitToVenue } from "../../config/socket";

const router = Router();
const HOLD_DURATION_SECONDS = 600; // 10 minutes
const HOLD_DURATION_MS = HOLD_DURATION_SECONDS * 1000;

export async function expireStaleHolds() {
  await Booking.updateMany(
    { status: "held", holdExpiresAt: { $lte: new Date() } },
    { $set: { status: "expired" } }
  );
}

async function broadcastSlotUpdate(payload: {
  venueId: string;
  date: string;
  resourceName: string;
  startTime: string;
  status: string;
}) {
  const published = await publishEvent(REDIS_CHANNELS.SLOTS, payload);
  if (!published) {
    emitToVenue(payload.venueId, "slot:updated", payload);
  }
}

router.use(authenticate);

router.get("/", async (req: AuthRequest, res: Response) => {
  await expireStaleHolds();

  const filter: Record<string, unknown> = {};
  if (req.user!.role === "player") {
    filter.user = req.user!.id;
  } else if (req.user!.role === "venue_owner") {
    const ownedVenues = await Venue.find({ owner: req.user!.id }).select("_id").lean();
    const ownedIds = ownedVenues.map((v) => v._id);
    filter.$or = [{ user: req.user!.id }, { venue: { $in: ownedIds } }];
  }

  const bookings = await Booking.find(filter)
    .populate("user", "name email phone")
    .populate("venue", "name address city hourlyRate")
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(res, bookings);
});

router.post(
  "/",
  [
    body("venue").notEmpty().withMessage("Venue ID is required"),
    body("sportType").notEmpty().withMessage("Sport type is required"),
    body("date").notEmpty().withMessage("Date is required"),
    body("startTime").notEmpty().withMessage("Start time is required"),
    body("endTime").notEmpty().withMessage("End time is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    await expireStaleHolds();

    const { venue: venueId, resourceName, sportType, date, startTime, endTime, notes } = req.body;
    const courtName = resourceName || "Main Court";
    const lockKey = `lock:slot:${venueId}:${courtName}:${date}:${startTime}`;
    const locked = await acquireSlotLock(lockKey, 10);
    if (!locked) {
      throw new ApiError(409, "Slot is currently being booked by another user. Please retry.");
    }

    try {
      const venue = await Venue.findById(venueId);
      if (!venue || !venue.isActive) throw new ApiError(404, "Venue not found");

      const resource = venue.resources?.find((r) => r.name === courtName);
      if ((venue.blockedDates || []).includes(date) || resource?.status === "maintenance") {
        throw new ApiError(409, "Selected venue date or court is blocked for maintenance");
      }

      const startHour = parseInt(startTime.split(":")[0], 10);
      const endHour = parseInt(endTime.split(":")[0], 10);
      if (Number.isNaN(startHour) || Number.isNaN(endHour) || endHour <= startHour) {
        throw new ApiError(400, "End time must be after start time");
      }

      const slotHours: string[] = [];
      for (let h = startHour; h < endHour; h++) {
        slotHours.push(`${String(h).padStart(2, "0")}:00`);
      }

      const redisHoldChecks = await Promise.all(
        slotHours.map((hr) => hasActiveSlotHold(String(venueId), courtName, date, hr))
      );
      const redisHeld = redisHoldChecks.some(Boolean);
      const conflict = await Booking.findOne({
        venue: venueId,
        resourceName: courtName,
        date,
        status: { $in: ["held", "pending", "confirmed", "in_progress"] },
        $or: [{ startTime: { $lt: endTime }, endTime: { $gt: startTime } }],
      });
      if (redisHeld || conflict) {
        throw new ApiError(409, "Selected time slot is currently held or already booked");
      }

      const baseRate = resource?.hourlyRate ?? venue.hourlyRate;
      const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
      let totalAmount = 0;
      for (const hr of slotHours) {
        let hourRate = baseRate;
        for (const rule of venue.pricingRules || []) {
          const dayMatch = !rule.daysOfWeek?.length || rule.daysOfWeek.includes(dayOfWeek);
          if (dayMatch && hr >= rule.startTime && hr < rule.endTime) {
            hourRate = Math.round(baseRate * rule.multiplier);
            break;
          }
        }
        totalAmount += hourRate;
      }

      const { platformFee, netAmount } = calculateFeeBreakdown(totalAmount);

      const booking = await Booking.create({
        bookingNumber: generateRefCode("BK"),
        user: req.user!.id,
        venue: venueId,
        resourceName: courtName,
        sportType,
        date,
        startTime,
        endTime,
        totalAmount,
        platformFee,
        netAmount,
        status: "held",
        holdExpiresAt: new Date(Date.now() + HOLD_DURATION_MS),
        notes,
      });

      await Promise.all(
        slotHours.map((hr) =>
          setSlotHold(String(venueId), courtName, date, hr, String(booking._id), HOLD_DURATION_SECONDS)
        )
      );
      await delCacheByPrefix(`venues:slots:${venueId}:`);
      await broadcastSlotUpdate({
        venueId: String(venueId),
        date,
        resourceName: courtName,
        startTime,
        status: "held",
      });

      const populated = await booking.populate([
        { path: "venue", select: "name address city hourlyRate" },
        { path: "user", select: "name email" },
      ]);

      return sendSuccess(res, populated, "Slot held for 10 minutes. Complete payment to confirm.", 201);
    } finally {
      await releaseSlotLock(lockKey);
    }
  }
);

router.patch("/:id/status", async (req: AuthRequest, res: Response) => {
  const { status, cancellationReason } = req.body;
  const allowedStatuses = ["pending", "confirmed", "in_progress", "completed", "cancelled", "no_show"];
  if (!allowedStatuses.includes(status)) {
    throw new ApiError(400, "Invalid booking status");
  }

  const booking = await Booking.findById(req.params.id).populate("venue", "name owner");
  if (!booking) throw new ApiError(404, "Booking not found");

  const venueOwnerId = String((booking.venue as { owner?: unknown })?.owner || "");
  const isOwner = String(booking.user) === req.user!.id;
  const isVenueOwner = req.user!.role === "venue_owner" && venueOwnerId === req.user!.id;
  const isAdmin = req.user!.role === "admin";

  if (!isAdmin && !isVenueOwner) {
    if (!isOwner) {
      throw new ApiError(403, "Not allowed to update this booking");
    }
    if (status !== "cancelled") {
      throw new ApiError(403, "Only venue owners or admins can set this booking status");
    }
  }

  booking.status = status;
  if (status === "cancelled") {
    booking.cancellationReason = cancellationReason || "Cancelled by user";
    booking.cancelledAt = new Date();
  }
  await booking.save();

  const venueId = String((booking.venue as { _id?: unknown })?._id || booking.venue);
  if (["confirmed", "cancelled", "completed", "no_show"].includes(status)) {
    const sH = parseInt(booking.startTime.split(":")[0], 10);
    const eH = parseInt(booking.endTime.split(":")[0], 10);
    const hrs: string[] = [];
    for (let h = sH; h < Math.max(sH + 1, eH); h++) {
      hrs.push(`${String(h).padStart(2, "0")}:00`);
    }
    await Promise.all(hrs.map((hr) => clearSlotHold(venueId, booking.resourceName, booking.date, hr)));
    await delCacheByPrefix(`venues:slots:${venueId}:`);
    await broadcastSlotUpdate({
      venueId,
      date: booking.date,
      resourceName: booking.resourceName,
      startTime: booking.startTime,
      status: status === "cancelled" ? "available" : "booked",
    });
  }

  await logAudit({
    actor: req.user!.id,
    action: `booking.${status}`,
    entityType: "Booking",
    entityId: String(booking._id),
    details: { bookingNumber: booking.bookingNumber, status, cancellationReason },
  });

  if (status === "confirmed" || status === "cancelled") {
    await notifyUser(
      booking.user,
      status === "confirmed" ? "booking_confirmed" : "booking_cancelled",
      `Booking ${status}`,
      `Your booking ${booking.bookingNumber} for ${booking.date} (${booking.startTime}-${booking.endTime}) is ${status}.`,
      { bookingId: booking._id }
    );
  }

  return sendSuccess(res, booking, `Booking ${status}`);
});

export default router;
