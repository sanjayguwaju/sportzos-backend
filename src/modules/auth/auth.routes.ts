import { Router, Response } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { body } from "express-validator";
import { User } from "../../models/User.model";
import { env } from "../../config/env";
import { getCache, setCache, redis } from "../../config/redis";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { sendEmail, sendSms } from "../../utils/messaging";

const router = Router();
const memoryOtpStore = new Map<string, { otp: string; expiresAt: number }>();

function signTokens(userId: string, role: string) {
  const accessToken = jwt.sign({ sub: userId, role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  const refreshToken = jwt.sign({ sub: userId, role }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  return { accessToken, refreshToken };
}

router.post(
  "/register",
  [
    body("name").trim().notEmpty().withMessage("Name is required"),
    body("email").isEmail().withMessage("Valid email is required"),
    body("password").isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
    body("role").optional().isIn(["player", "venue_owner", "coach", "organizer"]),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const { name, email, phone, password, role, city } = req.body;
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      throw new ApiError(409, "Email already registered");
    }

    const user = await User.create({
      name,
      email,
      phone,
      password,
      role: role || "player",
      city: city || "Kathmandu",
    });

    await sendEmail(
      user.email,
      "Welcome to SportzOS",
      `<p>Hi ${user.name}, welcome to SportzOS! Your account is ready.</p>`
    );

    const tokens = signTokens(String(user._id), user.role);
    return sendSuccess(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          city: user.city,
        },
        ...tokens,
      },
      "Registered successfully",
      201
    );
  }
);

router.post(
  "/login",
  [
    body("email").isEmail().withMessage("Valid email is required"),
    body("password").notEmpty().withMessage("Password is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select("+password");
    if (!user || !(await user.comparePassword(password))) {
      throw new ApiError(401, "Invalid email or password");
    }
    if (!user.isActive) {
      throw new ApiError(403, "Account is deactivated");
    }

    const tokens = signTokens(String(user._id), user.role);
    return sendSuccess(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          city: user.city,
        },
        ...tokens,
      },
      "Logged in successfully"
    );
  }
);

// ─── Phone OTP Authentication ─────────────────────────────────────────────────
router.post(
  "/otp/send",
  [body("phone").trim().notEmpty().withMessage("Phone number is required"), validateRequest],
  async (req: AuthRequest, res: Response) => {
    const phone = String(req.body.phone).trim();
    const otp = String(crypto.randomInt(100000, 999999));

    if (redis.status === "ready") {
      await setCache(`otp:${phone}`, { otp }, 300);
    } else {
      memoryOtpStore.set(phone, { otp, expiresAt: Date.now() + 300_000 });
    }

    await sendSms(phone, `Your SportzOS login OTP is ${otp}. Valid for 5 minutes.`);

    return sendSuccess(
      res,
      {
        phone,
        expiresInSeconds: 300,
        ...(env.SMS_TOKEN ? {} : { devOtp: otp }),
      },
      "OTP sent"
    );
  }
);

router.post(
  "/otp/verify",
  [
    body("phone").trim().notEmpty().withMessage("Phone number is required"),
    body("otp").trim().notEmpty().withMessage("OTP is required"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const phone = String(req.body.phone).trim();
    const otp = String(req.body.otp).trim();

    let storedOtp: string | null = null;
    if (redis.status === "ready") {
      const cached = await getCache<{ otp: string }>(`otp:${phone}`);
      storedOtp = cached?.otp || null;
      if (storedOtp === otp) await redis.del(`otp:${phone}`);
    } else {
      const entry = memoryOtpStore.get(phone);
      if (entry && entry.expiresAt > Date.now()) {
        storedOtp = entry.otp;
        if (storedOtp === otp) memoryOtpStore.delete(phone);
      }
    }

    if (!storedOtp || storedOtp !== otp) {
      throw new ApiError(401, "Invalid or expired OTP");
    }

    let user = await User.findOne({ phone });
    if (!user) {
      user = await User.create({
        name: req.body.name || `Player ${phone.slice(-4)}`,
        email: `${phone.replace(/\D/g, "")}@phone.sportzos.local`,
        phone,
        password: crypto.randomBytes(12).toString("hex"),
        role: "player",
      });
    }

    const tokens = signTokens(String(user._id), user.role);
    return sendSuccess(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          city: user.city,
        },
        ...tokens,
      },
      "OTP verified"
    );
  }
);

router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.id).select("-password").lean();
  if (!user) throw new ApiError(404, "User not found");
  return sendSuccess(res, { ...user, id: user._id });
});

router.post("/refresh", async (req: AuthRequest, res: Response) => {
  const { refreshToken } = req.body;
  if (!refreshToken) throw new ApiError(400, "Refresh token required");

  try {
    const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { sub: string; role: string };
    const tokens = signTokens(decoded.sub, decoded.role);
    return sendSuccess(res, tokens, "Token refreshed");
  } catch {
    throw new ApiError(401, "Invalid refresh token");
  }
});

export default router;
