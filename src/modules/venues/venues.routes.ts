import { Router, Response } from "express";
import { body } from "express-validator";
import { Venue } from "../../models/Venue.model";
import { Booking } from "../../models/Booking.model";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { logAudit, notifyUser } from "../../utils/helpers";
import { delCacheByPrefix, getCache, setCache } from "../../config/redis";

const router = Router();

router.get("/", async (req: AuthRequest, res: Response) => {
  const { sport, city, status, search } = req.query;
  const cacheKey = `venues:list:${sport || ""}:${city || ""}:${status || ""}:${search || ""}`;
  const cached = await getCache<unknown[]>(cacheKey);
  if (cached) return sendSuccess(res, cached);

  const filter: Record<string, unknown> = { isActive: true };
  if (sport) filter.sportTypes = { $in: [String(sport)] };
  if (city) filter.city = new RegExp(String(city), "i");
  if (status) filter.status = String(status);
  if (search) filter.name = new RegExp(String(search), "i");

  const venues = await Venue.find(filter).populate("owner", "name email phone").sort({ createdAt: -1 }).lean();
  await setCache(cacheKey, venues, 60);
  return sendSuccess(res, venues);
});

router.get("/:id", async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id).populate("owner", "name email phone").lean();
  if (!venue) throw new ApiError(404, "Venue not found");
  return sendSuccess(res, venue);
});

// Dynamic slot availability with pricing rules, blocked dates, and hold expiry
router.get("/:id/slots", async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id).lean();
  if (!venue || !venue.isActive) throw new ApiError(404, "Venue not found");

  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const resourceName = String(req.query.resourceName || venue.resources?.[0]?.name || "Main Court");
  const slotCacheKey = `venues:slots:${venue._id}:${date}:${resourceName}`;
  const cachedSlots = await getCache<unknown[]>(slotCacheKey);
  if (cachedSlots) return sendSuccess(res, cachedSlots);

  await Booking.updateMany(
    { venue: venue._id, date, status: "held", holdExpiresAt: { $lte: new Date() } },
    { $set: { status: "expired" } }
  );

  const activeBookings = await Booking.find({
    venue: venue._id,
    resourceName,
    date,
    status: { $in: ["held", "pending", "confirmed", "in_progress"] },
  }).lean();

  const resource = venue.resources?.find((r) => r.name === resourceName);
  const baseRate = resource?.hourlyRate ?? venue.hourlyRate;
  const isDateBlocked = (venue.blockedDates || []).includes(date) || resource?.status === "maintenance";
  const dayOfWeek = new Date(`${date}T00:00:00`).getDay();

  const openHour = parseInt((venue.openTime || "06:00").split(":")[0], 10);
  const closeHour = parseInt((venue.closeTime || "22:00").split(":")[0], 10);

  const slots = [];
  for (let h = openHour; h < closeHour; h++) {
    const startTime = `${String(h).padStart(2, "0")}:00`;
    const endTime = `${String(h + 1).padStart(2, "0")}:00`;

    let hourlyRate = baseRate;
    let pricingLabel = "Standard";
    for (const rule of venue.pricingRules || []) {
      const dayMatch = !rule.daysOfWeek?.length || rule.daysOfWeek.includes(dayOfWeek);
      if (dayMatch && startTime >= rule.startTime && startTime < rule.endTime) {
        hourlyRate = Math.round(baseRate * rule.multiplier);
        pricingLabel = rule.label;
        break;
      }
    }

    const match = activeBookings.find((b) => b.startTime < endTime && b.endTime > startTime);
    const status = isDateBlocked ? "blocked" : !match ? "available" : match.status === "held" ? "held" : "booked";

    slots.push({
      startTime,
      endTime,
      status,
      hourlyRate,
      pricingLabel,
      resourceName,
      date,
    });
  }

  await setCache(slotCacheKey, slots, 30);
  return sendSuccess(res, slots);
});

router.post(
  "/",
  authenticate,
  authorize("create", "Venue"),
  [
    body("name").trim().notEmpty().withMessage("Venue name is required"),
    body("address").trim().notEmpty().withMessage("Address is required"),
    body("hourlyRate").isNumeric().withMessage("Hourly rate must be a number"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const venue = await Venue.create({
      ...req.body,
      owner: req.user!.id,
      status: req.user!.role === "admin" ? "approved" : "pending",
    });
    await delCacheByPrefix("venues:list:");
    return sendSuccess(res, venue, "Venue created", 201);
  }
);

router.patch("/:id", authenticate, authorize("update", "Venue"), async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id);
  if (!venue) throw new ApiError(404, "Venue not found");
  if (req.user!.role !== "admin" && String(venue.owner) !== req.user!.id) {
    throw new ApiError(403, "You can only edit your own venues");
  }

  Object.assign(venue, req.body);
  await venue.save();
  await delCacheByPrefix("venues:");
  return sendSuccess(res, venue, "Venue updated");
});

router.patch("/:id/resources", authenticate, authorize("update", "Venue"), async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id);
  if (!venue) throw new ApiError(404, "Venue not found");
  if (req.user!.role !== "admin" && String(venue.owner) !== req.user!.id) {
    throw new ApiError(403, "You can only manage your own venue resources");
  }

  venue.resources = req.body.resources || [];
  await venue.save();
  await delCacheByPrefix("venues:");
  return sendSuccess(res, venue, "Venue resources updated");
});

router.patch("/:id/schedule", authenticate, authorize("update", "Venue"), async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id);
  if (!venue) throw new ApiError(404, "Venue not found");
  if (req.user!.role !== "admin" && String(venue.owner) !== req.user!.id) {
    throw new ApiError(403, "You can only manage your own venue schedule");
  }

  if (req.body.openTime) venue.openTime = req.body.openTime;
  if (req.body.closeTime) venue.closeTime = req.body.closeTime;
  if (Array.isArray(req.body.pricingRules)) venue.pricingRules = req.body.pricingRules;
  if (Array.isArray(req.body.blockedDates)) venue.blockedDates = req.body.blockedDates;

  await venue.save();
  await delCacheByPrefix("venues:");
  return sendSuccess(res, venue, "Venue schedule & pricing updated");
});

router.patch("/:id/approve", authenticate, authorize("manage", "Admin"), async (req: AuthRequest, res: Response) => {
  const { status } = req.body;
  if (!["approved", "rejected", "pending"].includes(status)) {
    throw new ApiError(400, "Invalid status");
  }
  const venue = await Venue.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!venue) throw new ApiError(404, "Venue not found");

  await delCacheByPrefix("venues:");
  await logAudit({
    actor: req.user!.id,
    action: `venue.${status}`,
    entityType: "Venue",
    entityId: String(venue._id),
    details: { name: venue.name, status },
  });

  await notifyUser(
    venue.owner,
    "verification_approved",
    `Venue ${status}`,
    `Your venue "${venue.name}" has been marked as ${status}.`,
    { venueId: venue._id, status }
  );

  return sendSuccess(res, venue, `Venue ${status}`);
});

router.delete("/:id", authenticate, authorize("delete", "Venue"), async (req: AuthRequest, res: Response) => {
  const venue = await Venue.findById(req.params.id);
  if (!venue) throw new ApiError(404, "Venue not found");
  if (req.user!.role !== "admin" && String(venue.owner) !== req.user!.id) {
    throw new ApiError(403, "You can only delete your own venues");
  }
  venue.isActive = false;
  await venue.save();
  await delCacheByPrefix("venues:");
  return sendSuccess(res, null, "Venue removed");
});

export default router;
