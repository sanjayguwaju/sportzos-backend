import { Router, Response } from "express";
import { body } from "express-validator";
import { Coach } from "../../models/Coach.model";
import { CoachSession } from "../../models/CoachSession.model";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { notifyUser } from "../../utils/helpers";

const router = Router();

router.get("/", async (req: AuthRequest, res: Response) => {
  const { sport, city } = req.query;
  const filter: Record<string, unknown> = { isActive: true };
  if (sport) filter.sports = { $in: [String(sport)] };
  if (city) filter.city = new RegExp(String(city), "i");

  const coaches = await Coach.find(filter).populate("user", "name email phone avatar city").lean();
  return sendSuccess(res, coaches);
});

router.post(
  "/",
  authenticate,
  authorize("create", "Coach"),
  [
    body("bio").trim().notEmpty().withMessage("Bio is required"),
    body("sports").isArray({ min: 1 }).withMessage("At least one sport is required"),
    body("hourlyRate").isNumeric().withMessage("Hourly rate is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const existing = await Coach.findOne({ user: req.user!.id });
    if (existing) {
      Object.assign(existing, req.body);
      await existing.save();
      return sendSuccess(res, existing, "Coach profile updated");
    }
    const coach = await Coach.create({ ...req.body, user: req.user!.id });
    return sendSuccess(res, coach, "Coach profile created", 201);
  }
);

router.get("/sessions/list", authenticate, async (req: AuthRequest, res: Response) => {
  const filter: Record<string, unknown> = {};
  if (req.user!.role === "player") {
    filter.player = req.user!.id;
  } else if (req.user!.role === "coach") {
    const coachProfile = await Coach.findOne({ user: req.user!.id });
    if (coachProfile) {
      filter.$or = [{ player: req.user!.id }, { coach: coachProfile._id }];
    } else {
      filter.player = req.user!.id;
    }
  }

  const sessions = await CoachSession.find(filter)
    .populate({ path: "coach", populate: { path: "user", select: "name email" } })
    .populate("player", "name email phone")
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(res, sessions);
});

router.post(
  "/sessions",
  authenticate,
  [
    body("coach").notEmpty().withMessage("Coach ID is required"),
    body("sport").notEmpty().withMessage("Sport is required"),
    body("date").notEmpty().withMessage("Date is required"),
    body("startTime").notEmpty().withMessage("Start time is required"),
    body("endTime").notEmpty().withMessage("End time is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const coach = await Coach.findById(req.body.coach);
    if (!coach || !coach.isActive) throw new ApiError(404, "Coach not found");

    const session = await CoachSession.create({
      ...req.body,
      player: req.user!.id,
      fee: coach.hourlyRate,
    });

    await notifyUser(
      coach.user,
      "booking_confirmed",
      "New Coaching Session",
      `${req.user!.name} booked a ${req.body.sport} session on ${req.body.date} (${req.body.startTime}-${req.body.endTime}).`,
      { sessionId: session._id }
    );

    return sendSuccess(res, session, "Coaching session booked", 201);
  }
);

router.patch("/sessions/:id/status", authenticate, async (req: AuthRequest, res: Response) => {
  const { status } = req.body;
  const allowed = ["pending", "confirmed", "completed", "cancelled"];
  if (!allowed.includes(status)) {
    throw new ApiError(400, "Invalid session status");
  }

  const session = await CoachSession.findById(req.params.id).populate("coach", "user");
  if (!session) throw new ApiError(404, "Session not found");

  const coachUserId = String((session.coach as { user?: unknown } | undefined)?.user || "");
  const isPlayer = String(session.player) === req.user!.id;
  const isCoach = coachUserId === req.user!.id;
  const isAdmin = req.user!.role === "admin";

  if (!isAdmin && !isCoach && !(isPlayer && status === "cancelled")) {
    throw new ApiError(403, "Not allowed to update this coaching session");
  }

  session.status = status;
  await session.save();

  await notifyUser(
    session.player,
    status === "cancelled" ? "booking_cancelled" : "booking_confirmed",
    `Coaching Session ${status}`,
    `Your ${session.sport} coaching session on ${session.date} (${session.startTime}-${session.endTime}) is ${status}.`,
    { sessionId: session._id }
  );

  return sendSuccess(res, session, `Session ${status}`);
});

export default router;
