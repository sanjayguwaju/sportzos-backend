import { Router, Response } from "express";
import { body } from "express-validator";
import mongoose from "mongoose";
import { Review } from "../../models/Review.model";
import { Venue } from "../../models/Venue.model";
import { Coach } from "../../models/Coach.model";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { delCacheByPrefix } from "../../config/redis";

const router = Router();

async function recalculateAverageRating(targetType: string, targetId: string) {
  const agg = await Review.aggregate([
    { $match: { targetType, targetId: new mongoose.Types.ObjectId(targetId) } },
    { $group: { _id: null, avgRating: { $avg: "$rating" } } },
  ]);
  const avg = agg[0]?.avgRating ? Math.round(agg[0].avgRating * 10) / 10 : 4.5;

  if (targetType === "venue") {
    await Venue.findByIdAndUpdate(targetId, { rating: avg });
    await delCacheByPrefix("venues:list:");
  } else if (targetType === "coach") {
    await Coach.findByIdAndUpdate(targetId, { rating: avg });
  }
}

router.get("/", async (req: AuthRequest, res: Response) => {
  const { targetType, targetId } = req.query;
  const filter: Record<string, unknown> = {};
  if (targetType) filter.targetType = String(targetType);
  if (targetId) filter.targetId = String(targetId);

  const reviews = await Review.find(filter)
    .populate("user", "name avatar")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, reviews);
});

router.post(
  "/",
  authenticate,
  [
    body("targetType").isIn(["venue", "coach", "product"]),
    body("targetId").notEmpty(),
    body("rating").isInt({ min: 1, max: 5 }),
    body("comment").trim().notEmpty(),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const { targetType, targetId, rating, comment } = req.body;

    const review = await Review.findOneAndUpdate(
      { user: req.user!.id, targetType, targetId },
      { rating: Number(rating), comment },
      { upsert: true, new: true, runValidators: true }
    );

    await recalculateAverageRating(targetType, targetId);
    const populated = await review.populate("user", "name avatar");
    return sendSuccess(res, populated, "Review submitted", 201);
  }
);

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, "Review not found");
  if (req.user!.role !== "admin" && String(review.user) !== req.user!.id) {
    throw new ApiError(403, "Not allowed to delete this review");
  }

  const { targetType, targetId } = review;
  await review.deleteOne();
  await recalculateAverageRating(targetType, String(targetId));
  return sendSuccess(res, null, "Review deleted");
});

export default router;
