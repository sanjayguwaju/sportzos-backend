import dotenv from "dotenv";

dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT) || 8081,
  PUBLIC_API_URL: process.env.PUBLIC_API_URL || "http://localhost:8085",
  FRONTEND_URL: process.env.FRONTEND_URL || "http://localhost:3005",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/sme_sports",
  REDIS_URL: process.env.REDIS_URL || "",
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: Number(process.env.REDIS_PORT) || 6379,
  JWT_SECRET: process.env.JWT_SECRET || "sme-super-secret-jwt-key-change-in-production-32chars",
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || "sme-super-secret-refresh-key-change-in-production",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "1d",
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS || "http://localhost:5173,http://localhost:3000,http://localhost:3005")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  // eSewa v2
  ESEWA_MERCHANT_ID: process.env.ESEWA_MERCHANT_ID || "EPAYTEST",
  ESEWA_SECRET: process.env.ESEWA_SECRET || "8gBm/:&EnhH.1/q",
  ESEWA_FORM_URL: process.env.ESEWA_FORM_URL || "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
  // Khalti ePayment v2
  KHALTI_SECRET_KEY: process.env.KHALTI_SECRET_KEY || "test_secret_key",
  KHALTI_API_URL: process.env.KHALTI_API_URL || "https://a.khalti.com/api/v2",
  // SMTP Email
  SMTP_HOST: process.env.SMTP_HOST || "",
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  SMTP_FROM: process.env.SMTP_FROM || "SportzOS <noreply@sportzos.com>",
  // Sparrow SMS (Nepal)
  SMS_API_URL: process.env.SMS_API_URL || "https://api.sparrowsms.com/v2/sms/",
  SMS_TOKEN: process.env.SMS_TOKEN || "",
  SMS_FROM: process.env.SMS_FROM || "SportzOS",
};
