import { Router, Response } from "express";
import { Notification } from "../../models/Notification.model";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";

const router = Router();

router.use(authenticate);

router.get("/", async (req: AuthRequest, res: Response) => {
  const notifications = await Notification.find({ user: req.user!.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return sendSuccess(res, notifications);
});

router.get("/unread-count", async (req: AuthRequest, res: Response) => {
  const count = await Notification.countDocuments({ user: req.user!.id, isRead: false });
  return sendSuccess(res, { count });
});

router.patch("/:id/read", async (req: AuthRequest, res: Response) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user!.id },
    { isRead: true, readAt: new Date() },
    { new: true }
  );
  if (!notification) throw new ApiError(404, "Notification not found");
  return sendSuccess(res, notification);
});

router.patch("/read-all", async (req: AuthRequest, res: Response) => {
  await Notification.updateMany(
    { user: req.user!.id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return sendSuccess(res, null, "All notifications marked as read");
});

export default router;
