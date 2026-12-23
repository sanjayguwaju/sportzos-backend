import { Router, Response } from "express";
import { body } from "express-validator";
import { Event } from "../../models/Event.model";
import { EventRegistration } from "../../models/EventRegistration.model";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { generateRefCode, notifyUser } from "../../utils/helpers";

const router = Router();

router.get("/", async (req: AuthRequest, res: Response) => {
  const { sport, status, city } = req.query;
  const filter: Record<string, unknown> = {};
  if (sport) filter.sportType = new RegExp(String(sport), "i");
  if (status) filter.status = String(status);
  if (city) filter.city = new RegExp(String(city), "i");

  const events = await Event.find(filter)
    .populate("organizer", "name email")
    .sort({ startDate: 1 })
    .lean();
  return sendSuccess(res, events);
});

router.post(
  "/",
  authenticate,
  authorize("create", "Event"),
  [
    body("title").trim().notEmpty().withMessage("Title is required"),
    body("sportType").notEmpty().withMessage("Sport type is required"),
    body("venueName").notEmpty().withMessage("Venue name is required"),
    body("ticketPrice").isNumeric().withMessage("Ticket price must be numeric"),
    body("maxParticipants").isInt({ min: 1 }).withMessage("Max participants required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const event = await Event.create({
      ...req.body,
      organizer: req.user!.id,
    });
    return sendSuccess(res, event, "Event created", 201);
  }
);

router.post("/:id/register", authenticate, async (req: AuthRequest, res: Response) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, "Event not found");
  if (event.registeredCount >= event.maxParticipants) {
    throw new ApiError(400, "Event is full");
  }

  const ticketCode = generateRefCode("TKT");
  const registration = await EventRegistration.create({
    event: event._id,
    user: req.user!.id,
    teamName: req.body.teamName,
    ticketCode,
    amountPaid: event.ticketPrice,
    paymentStatus: event.ticketPrice === 0 ? "paid" : "unpaid",
  });

  event.registeredCount += 1;
  await event.save();

  await notifyUser(
    req.user!.id,
    "ticket_confirmed",
    "Event Ticket Issued",
    `You registered for "${event.title}". Ticket code: ${ticketCode}.`,
    { eventId: event._id, ticketCode }
  );

  return sendSuccess(res, registration, "Registered for event", 201);
});

router.post("/tickets/:ticketCode/checkin", authenticate, async (req: AuthRequest, res: Response) => {
  if (!["admin", "organizer"].includes(req.user!.role)) {
    throw new ApiError(403, "Only organizers or admins can check in tickets");
  }

  const registration = await EventRegistration.findOne({ ticketCode: req.params.ticketCode }).populate(
    "event",
    "title"
  );
  if (!registration) throw new ApiError(404, "Ticket not found");
  if (registration.status === "checked_in") {
    throw new ApiError(400, "Ticket already checked in");
  }
  if (registration.status === "cancelled") {
    throw new ApiError(400, "Ticket is cancelled");
  }

  registration.status = "checked_in";
  registration.checkedInAt = new Date();
  await registration.save();

  return sendSuccess(res, registration, "Ticket checked in");
});

router.get("/registrations/me", authenticate, async (req: AuthRequest, res: Response) => {
  const registrations = await EventRegistration.find({ user: req.user!.id })
    .populate("event", "title sportType venueName startDate ticketPrice status")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, registrations);
});

router.get("/:id/registrations", authenticate, async (req: AuthRequest, res: Response) => {
  if (!["admin", "organizer"].includes(req.user!.role)) {
    throw new ApiError(403, "Only organizers or admins can view event registrations");
  }
  const registrations = await EventRegistration.find({ event: req.params.id })
    .populate("user", "name email phone")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, registrations);
});

export default router;
