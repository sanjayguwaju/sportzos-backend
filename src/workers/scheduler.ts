import { Booking } from "../models/Booking.model";
import { delCacheByPrefix } from "../config/redis";
import { emitToVenue } from "../config/socket";
import { notifyUser } from "../utils/helpers";
import logger from "../config/logger";

export function startBackgroundWorkers() {
  // Run every 60 seconds: expire stale held bookings & emit live slot updates
  const timer = setInterval(async () => {
    try {
      const expired = await Booking.find({
        status: "held",
        holdExpiresAt: { $lte: new Date() },
      })
        .select("_id venue user bookingNumber date startTime")
        .lean();

      if (!expired.length) return;

      await Booking.updateMany(
        { _id: { $in: expired.map((b) => b._id) } },
        { $set: { status: "expired" } }
      );

      for (const b of expired) {
        const venueId = String(b.venue);
        await delCacheByPrefix(`venues:slots:${venueId}:`);
        emitToVenue(venueId, "slot:updated", { venueId, date: b.date, startTime: b.startTime, status: "available" });
        await notifyUser(
          b.user,
          "booking_cancelled",
          "Slot Hold Expired",
          `Your 10-minute hold for ${b.bookingNumber} expired because payment was not completed.`
        );
      }

      logger.info(`Worker expired ${expired.length} stale booking hold(s)`);
    } catch (err: any) {
      logger.warn(`Background worker error: ${err.message}`);
    }
  }, 60_000);

  timer.unref();
  logger.info("Background scheduler started (60s interval)");
}
