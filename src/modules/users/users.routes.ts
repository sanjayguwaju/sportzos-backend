import { Router, Response } from "express";
import { body } from "express-validator";
import { User } from "../../models/User.model";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";

const router = Router();

router.use(authenticate);

router.get("/", authorize("manage", "Admin"), async (_req: AuthRequest, res: Response) => {
  const users = await User.find().select("-password").sort({ createdAt: -1 }).lean();
  return sendSuccess(res, users);
});

router.patch("/me", async (req: AuthRequest, res: Response) => {
  const { name, phone, city, avatar } = req.body;
  const update: Record<string, unknown> = {};
  if (typeof name === "string" && name.trim()) update.name = name.trim();
  if (typeof phone === "string") update.phone = phone.trim();
  if (typeof city === "string") update.city = city.trim();
  if (typeof avatar === "string") update.avatar = avatar.trim();

  const user = await User.findByIdAndUpdate(
    req.user!.id,
    { $set: update },
    { new: true, runValidators: true }
  ).select("-password");

  if (!user) throw new ApiError(404, "User not found");
  return sendSuccess(res, { ...user.toObject(), id: user._id }, "Profile updated");
});

router.patch(
  "/me/password",
  [
    body("currentPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword").isLength({ min: 6 }).withMessage("New password must be at least 6 characters"),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const user = await User.findById(req.user!.id).select("+password");
    if (!user) throw new ApiError(404, "User not found");

    const matches = await user.comparePassword(req.body.currentPassword);
    if (!matches) throw new ApiError(400, "Current password is incorrect");

    user.password = req.body.newPassword;
    await user.save();
    return sendSuccess(res, null, "Password updated successfully");
  }
);

router.patch("/:id/status", authorize("manage", "Admin"), async (req: AuthRequest, res: Response) => {
  const { isActive, role } = req.body;
  const update: Record<string, unknown> = {};
  if (typeof isActive === "boolean") update.isActive = isActive;
  if (role) update.role = role;

  const user = await User.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).select("-password");
  if (!user) throw new ApiError(404, "User not found");
  return sendSuccess(res, user, "User updated");
});

export default router;
