import { Router, Response } from "express";
import { User } from "../../models/User.model";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";

const router = Router();

router.use(authenticate);

router.get("/", authorize("manage", "Admin"), async (_req: AuthRequest, res: Response) => {
  const users = await User.find().select("-password").sort({ createdAt: -1 }).lean();
  return sendSuccess(res, users);
});

router.patch("/me", async (req: AuthRequest, res: Response) => {
  const { name, phone, city, avatar } = req.body;
  const user = await User.findByIdAndUpdate(
    req.user!.id,
    { $set: { name, phone, city, avatar } },
    { new: true, runValidators: true }
  ).select("-password");

  if (!user) throw new ApiError(404, "User not found");
  return sendSuccess(res, user, "Profile updated");
});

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
