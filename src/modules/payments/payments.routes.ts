import { Router, Request, Response } from "express";
import { body } from "express-validator";
import { Payment } from "../../models/Payment.model";
import { Refund } from "../../models/Refund.model";
import { Settlement } from "../../models/Settlement.model";
import { Booking } from "../../models/Booking.model";
import { CoachSession } from "../../models/CoachSession.model";
import { EventRegistration } from "../../models/EventRegistration.model";
import { Order } from "../../models/Order.model";
import { Product } from "../../models/Product.model";
import { env } from "../../config/env";
import { authenticate, authorize, AuthRequest } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { ApiError, sendSuccess } from "../../utils/ApiResponse";
import { calculateFeeBreakdown, generateRefCode, logAudit, notifyUser } from "../../utils/helpers";
import { REDIS_CHANNELS, clearSlotHold, delCacheByPrefix, publishEvent } from "../../config/redis";
import {
  generateEsewaSignature,
  initiateKhaltiPayment,
  verifyEsewaCallbackSignature,
  verifyKhaltiPayment,
} from "./providers";

const router = Router();

async function settlePaymentReference(payment: InstanceType<typeof Payment>) {
  if (payment.referenceType === "booking") {
    const booking = await Booking.findByIdAndUpdate(
      payment.referenceId,
      {
        paymentStatus: "paid",
        status: "confirmed",
        $unset: { holdExpiresAt: 1 },
      },
      { new: true }
    );
    if (booking) {
      const venueId = String(booking.venue);
      const sH = parseInt(booking.startTime.split(":")[0], 10);
      const eH = parseInt(booking.endTime.split(":")[0], 10);
      const hrs: string[] = [];
      for (let h = sH; h < Math.max(sH + 1, eH); h++) {
        hrs.push(`${String(h).padStart(2, "0")}:00`);
      }
      await Promise.all(hrs.map((hr) => clearSlotHold(venueId, booking.resourceName, booking.date, hr)));
      await delCacheByPrefix(`venues:slots:${venueId}:`);
      await publishEvent(REDIS_CHANNELS.SLOTS, {
        venueId,
        date: booking.date,
        resourceName: booking.resourceName,
        startTime: booking.startTime,
        status: "booked",
      });
    }
  } else if (payment.referenceType === "coach_session") {
    await CoachSession.findByIdAndUpdate(payment.referenceId, { paymentStatus: "paid", status: "confirmed" });
  } else if (payment.referenceType === "event") {
    await EventRegistration.findByIdAndUpdate(payment.referenceId, { paymentStatus: "paid" });
  } else if (payment.referenceType === "order") {
    await Order.findByIdAndUpdate(payment.referenceId, { paymentStatus: "paid", status: "confirmed" });
  }

  await notifyUser(
    payment.user,
    "payment_received",
    "Payment Confirmed",
    `Payment ${payment.transactionId} of NPR ${payment.amount} via ${payment.provider.toUpperCase()} was verified.`,
    { paymentId: payment._id, transactionId: payment.transactionId }
  );
}

// ─── Public Provider Webhooks ─────────────────────────────────────────────────
router.post("/webhooks/esewa", async (req: Request, res: Response) => {
  const { data } = req.body;
  if (!data) throw new ApiError(400, "Missing eSewa encoded data");

  const { valid, payload } = verifyEsewaCallbackSignature(String(data));
  if (!valid || !payload) throw new ApiError(400, "Invalid eSewa HMAC signature");

  const transactionId = String(payload.transaction_uuid || "");
  const payment = await Payment.findOne({ transactionId });
  if (!payment) throw new ApiError(404, "Payment not found");

  if (payload.status === "COMPLETE" && payment.status !== "completed") {
    payment.status = "completed";
    payment.metadata = payload;
    await payment.save();
    await settlePaymentReference(payment);
  }

  return sendSuccess(res, payment, "eSewa webhook processed");
});

router.post("/webhooks/khalti", async (req: Request, res: Response) => {
  const { pidx, transactionId } = req.body;
  if (!pidx) throw new ApiError(400, "Missing Khalti pidx");

  const { completed, raw } = await verifyKhaltiPayment(String(pidx));
  const payment = await Payment.findOne(
    transactionId ? { transactionId } : { "metadata.pidx": String(pidx) }
  );
  if (!payment) throw new ApiError(404, "Payment not found");

  if (completed && payment.status !== "completed") {
    payment.status = "completed";
    payment.metadata = raw;
    await payment.save();
    await settlePaymentReference(payment);
  }

  return sendSuccess(res, payment, "Khalti webhook processed");
});

// ─── Authenticated Payment Endpoints ──────────────────────────────────────────
router.use(authenticate);

router.get("/", async (req: AuthRequest, res: Response) => {
  const filter =
    req.user!.role === "admin"
      ? {}
      : { $or: [{ user: req.user!.id }, { payee: req.user!.id }] };
  const payments = await Payment.find(filter)
    .populate("user", "name email")
    .populate("payee", "name email role")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, payments);
});

router.post(
  "/initiate",
  [
    body("referenceType").isIn(["booking", "coach_session", "event", "order"]),
    body("referenceId").notEmpty(),
    body("provider").isIn(["esewa", "khalti", "bank_transfer", "cash"]),
    body("amount").isNumeric(),
    validateRequest,
  ],
  async (req: AuthRequest, res: Response) => {
    const { referenceType, referenceId, provider, amount, idempotencyKey } = req.body;

    if (idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey });
      if (existing) {
        return sendSuccess(res, existing, "Existing payment returned (idempotent)");
      }
    }

    const numericAmount = Number(amount);
    const { platformFee, netAmount } = calculateFeeBreakdown(numericAmount);
    const transactionId = `TXN-${provider.toUpperCase()}-${generateRefCode("PAY").slice(4)}`;

    let payeeId = undefined;
    if (referenceType === "booking") {
      const b = await Booking.findById(referenceId).populate("venue", "owner");
      payeeId = (b?.venue as { owner?: unknown } | undefined)?.owner;
    } else if (referenceType === "coach_session") {
      const cs = await CoachSession.findById(referenceId).populate("coach", "user");
      payeeId = (cs?.coach as { user?: unknown } | undefined)?.user;
    } else if (referenceType === "event") {
      const reg = await EventRegistration.findById(referenceId).populate("event", "organizer");
      payeeId = (reg?.event as { organizer?: unknown } | undefined)?.organizer;
    } else if (referenceType === "order") {
      const ord = await Order.findById(referenceId).lean();
      if (ord?.items?.[0]?.product) {
        const prod = await Product.findById(ord.items[0].product).select("seller").lean();
        payeeId = prod?.seller;
      }
    }

    let gatewayData: Record<string, unknown> = {};
    if (provider === "esewa") {
      const signature = generateEsewaSignature({ totalAmount: numericAmount, transactionUuid: transactionId });
      gatewayData = {
        formUrl: env.ESEWA_FORM_URL,
        productCode: env.ESEWA_MERCHANT_ID,
        transactionUuid: transactionId,
        signature,
        signedFieldNames: "total_amount,transaction_uuid,product_code",
      };
    } else if (provider === "khalti") {
      gatewayData = await initiateKhaltiPayment({
        amountNpr: numericAmount,
        purchaseOrderId: transactionId,
        purchaseOrderName: `${referenceType}:${referenceId}`,
        returnUrl: `${env.FRONTEND_URL}/payments`,
        websiteUrl: env.FRONTEND_URL,
        customerInfo: { name: req.user!.name, email: req.user!.email, phone: req.user!.phone },
      });
    }

    const payment = await Payment.create({
      user: req.user!.id,
      payee: payeeId,
      referenceType,
      referenceId,
      provider,
      amount: numericAmount,
      platformFee,
      netAmount,
      transactionId,
      idempotencyKey,
      status: "initiated",
      metadata: gatewayData,
    });

    return sendSuccess(res, payment, "Payment initiated", 201);
  }
);

router.post("/:id/verify", async (req: AuthRequest, res: Response) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new ApiError(404, "Payment not found");

  if (payment.status === "completed") {
    return sendSuccess(res, payment, "Payment already verified");
  }

  // Optional real eSewa data or Khalti pidx verification
  if (req.body?.esewaData) {
    const { valid, payload } = verifyEsewaCallbackSignature(String(req.body.esewaData));
    if (!valid) throw new ApiError(400, "Invalid eSewa HMAC signature");
    payment.metadata = payload;
  } else if (req.body?.pidx) {
    const { completed, raw } = await verifyKhaltiPayment(String(req.body.pidx));
    if (!completed) throw new ApiError(400, "Khalti payment not completed");
    payment.metadata = raw;
  }

  payment.status = "completed";
  await payment.save();
  await settlePaymentReference(payment);

  await logAudit({
    actor: req.user!.id,
    action: "payment.verified",
    entityType: "Payment",
    entityId: String(payment._id),
    details: { transactionId: payment.transactionId, amount: payment.amount, provider: payment.provider },
  });

  return sendSuccess(res, payment, "Payment verified and completed");
});

// ─── Refunds ──────────────────────────────────────────────────────────────────
router.get("/refunds", async (req: AuthRequest, res: Response) => {
  const filter = req.user!.role === "admin" ? {} : { requestedBy: req.user!.id };
  const refunds = await Refund.find(filter)
    .populate("payment", "transactionId amount provider")
    .populate("requestedBy", "name email")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, refunds);
});

router.post(
  "/:id/refund",
  [body("reason").trim().notEmpty().withMessage("Refund reason is required"), validateRequest],
  async (req: AuthRequest, res: Response) => {
    const payment = await Payment.findById(req.params.id);
    if (!payment) throw new ApiError(404, "Payment not found");
    if (payment.status !== "completed") {
      throw new ApiError(400, "Only completed payments can be refunded");
    }

    const refundAmount = req.body.amount ? Math.min(Number(req.body.amount), payment.amount) : payment.amount;

    const refund = await Refund.create({
      refundNumber: generateRefCode("REF"),
      payment: payment._id,
      requestedBy: req.user!.id,
      amount: refundAmount,
      reason: req.body.reason,
      status: req.user!.role === "admin" ? "completed" : "pending",
      ...(req.user!.role === "admin" ? { processedBy: req.user!.id, processedAt: new Date() } : {}),
    });

    if (req.user!.role === "admin") {
      payment.status = "refunded";
      await payment.save();
    }

    await notifyUser(
      payment.user,
      "refund_processed",
      "Refund Request Recorded",
      `Refund ${refund.refundNumber} for NPR ${refund.amount} is ${refund.status}.`,
      { refundId: refund._id }
    );

    await logAudit({
      actor: req.user!.id,
      action: "payment.refund_requested",
      entityType: "Refund",
      entityId: String(refund._id),
      details: { refundNumber: refund.refundNumber, amount: refundAmount },
    });

    return sendSuccess(res, refund, "Refund processed", 201);
  }
);

router.patch(
  "/refunds/:id/status",
  authorize("manage", "Admin"),
  [body("status").isIn(["completed", "rejected"]).withMessage("Status must be completed or rejected"), validateRequest],
  async (req: AuthRequest, res: Response) => {
    const refund = await Refund.findById(req.params.id);
    if (!refund) throw new ApiError(404, "Refund not found");
    if (refund.status !== "pending") {
      throw new ApiError(400, `Refund is already ${refund.status}`);
    }

    refund.status = req.body.status;
    refund.processedBy = req.user!.id as unknown as typeof refund.processedBy;
    refund.processedAt = new Date();
    await refund.save();

    if (req.body.status === "completed") {
      await Payment.findByIdAndUpdate(refund.payment, { status: "refunded" });
    }

    await notifyUser(
      refund.requestedBy,
      "refund_processed",
      `Refund ${req.body.status}`,
      `Your refund ${refund.refundNumber} of NPR ${refund.amount} has been ${req.body.status}.`,
      { refundId: refund._id }
    );

    await logAudit({
      actor: req.user!.id,
      action: `refund.${req.body.status}`,
      entityType: "Refund",
      entityId: String(refund._id),
      details: { refundNumber: refund.refundNumber, amount: refund.amount, status: req.body.status },
    });

    return sendSuccess(res, refund, `Refund ${req.body.status}`);
  }
);

// ─── Settlements & Payouts ────────────────────────────────────────────────────
router.get("/settlements", async (req: AuthRequest, res: Response) => {
  const filter = req.user!.role === "admin" ? {} : { payee: req.user!.id };
  const settlements = await Settlement.find(filter)
    .populate("payee", "name email role")
    .sort({ createdAt: -1 })
    .lean();
  return sendSuccess(res, settlements);
});

router.post("/settlements/generate", authorize("manage", "Admin"), async (_req: AuthRequest, res: Response) => {
  const unsettled = await Payment.find({
    status: "completed",
    settled: false,
    payee: { $exists: true, $ne: null },
  });

  if (!unsettled.length) {
    return sendSuccess(res, [], "No unsettled payments found");
  }

  const byPayee = new Map<string, typeof unsettled>();
  for (const p of unsettled) {
    const key = String(p.payee);
    const list = byPayee.get(key) || [];
    list.push(p);
    byPayee.set(key, list);
  }

  const created = [];
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);

  for (const [payeeId, payments] of byPayee.entries()) {
    const grossAmount = payments.reduce((s, p) => s + p.amount, 0);
    const platformFee = payments.reduce((s, p) => s + p.platformFee, 0);
    const netAmount = payments.reduce((s, p) => s + p.netAmount, 0);

    const settlement = await Settlement.create({
      settlementNumber: generateRefCode("SET"),
      payee: payeeId,
      periodStart,
      periodEnd: now,
      grossAmount,
      platformFee,
      netAmount,
      items: payments.map((p) => ({
        referenceType: p.referenceType,
        referenceId: p.referenceId,
        amount: p.amount,
        platformFee: p.platformFee,
        netAmount: p.netAmount,
      })),
      status: "pending",
    });

    await Payment.updateMany({ _id: { $in: payments.map((p) => p._id) } }, { $set: { settled: true } });
    await notifyUser(
      payeeId,
      "settlement_ready",
      "Settlement Generated",
      `Settlement ${settlement.settlementNumber} of NPR ${netAmount} is ready for payout.`,
      { settlementId: settlement._id }
    );
    created.push(settlement);
  }

  return sendSuccess(res, created, "Settlements generated", 201);
});

router.patch("/settlements/:id/payout", authorize("manage", "Admin"), async (req: AuthRequest, res: Response) => {
  const settlement = await Settlement.findByIdAndUpdate(
    req.params.id,
    {
      status: "completed",
      transactionReference: req.body.transactionReference || generateRefCode("PAYOUT"),
      paidAt: new Date(),
    },
    { new: true }
  );
  if (!settlement) throw new ApiError(404, "Settlement not found");

  await logAudit({
    actor: req.user!.id,
    action: "settlement.paid",
    entityType: "Settlement",
    entityId: String(settlement._id),
    details: { settlementNumber: settlement.settlementNumber, netAmount: settlement.netAmount },
  });

  return sendSuccess(res, settlement, "Settlement marked as paid");
});

export default router;
