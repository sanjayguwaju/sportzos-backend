import crypto from "crypto";
import axios from "axios";
import { env } from "../../config/env";
import logger from "../../config/logger";

export function generateEsewaSignature(params: {
  totalAmount: number;
  transactionUuid: string;
  productCode?: string;
}): string {
  const productCode = params.productCode || env.ESEWA_MERCHANT_ID;
  const message = `total_amount=${params.totalAmount},transaction_uuid=${params.transactionUuid},product_code=${productCode}`;
  return crypto.createHmac("sha256", env.ESEWA_SECRET).update(message).digest("base64");
}

export function verifyEsewaCallbackSignature(encodedData: string): {
  valid: boolean;
  payload?: Record<string, unknown>;
} {
  try {
    const decoded = JSON.parse(Buffer.from(encodedData, "base64").toString("utf-8")) as Record<string, unknown>;
    const signedFields = String(decoded.signed_field_names || "")
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);

    if (!signedFields.length || !decoded.signature) {
      return { valid: false };
    }

    const message = signedFields.map((field) => `${field}=${decoded[field] ?? ""}`).join(",");
    const expected = crypto.createHmac("sha256", env.ESEWA_SECRET).update(message).digest("base64");
    return { valid: expected === decoded.signature, payload: decoded };
  } catch {
    return { valid: false };
  }
}

export async function initiateKhaltiPayment(params: {
  amountNpr: number;
  purchaseOrderId: string;
  purchaseOrderName: string;
  returnUrl: string;
  websiteUrl: string;
  customerInfo?: { name?: string; email?: string; phone?: string };
}) {
  if (!env.KHALTI_SECRET_KEY || env.KHALTI_SECRET_KEY.startsWith("test_secret")) {
    return {
      mode: "sandbox",
      pidx: `SANDBOX-PIDX-${params.purchaseOrderId}`,
      payment_url: `${params.returnUrl}?pidx=SANDBOX-PIDX-${params.purchaseOrderId}&status=Completed`,
    };
  }

  const res = await axios.post(
    `${env.KHALTI_API_URL}/epayment/initiate/`,
    {
      return_url: params.returnUrl,
      website_url: params.websiteUrl,
      amount: Math.round(params.amountNpr * 100), // Khalti expects paisa
      purchase_order_id: params.purchaseOrderId,
      purchase_order_name: params.purchaseOrderName,
      customer_info: params.customerInfo,
    },
    {
      headers: {
        Authorization: `Key ${env.KHALTI_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );
  return { mode: "live", ...res.data };
}

export async function verifyKhaltiPayment(pidx: string): Promise<{ completed: boolean; raw: Record<string, unknown> }> {
  if (!env.KHALTI_SECRET_KEY || env.KHALTI_SECRET_KEY.startsWith("test_secret") || pidx.startsWith("SANDBOX-")) {
    return { completed: true, raw: { pidx, status: "Completed", mode: "sandbox" } };
  }

  try {
    const res = await axios.post(
      `${env.KHALTI_API_URL}/epayment/lookup/`,
      { pidx },
      {
        headers: {
          Authorization: `Key ${env.KHALTI_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );
    return { completed: res.data?.status === "Completed", raw: res.data };
  } catch (err: any) {
    logger.error("Khalti lookup error:", err?.response?.data || err.message);
    return { completed: false, raw: err?.response?.data || { error: err.message } };
  }
}
