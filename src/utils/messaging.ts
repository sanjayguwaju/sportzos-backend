import nodemailer from "nodemailer";
import axios from "axios";
import { env } from "../config/env";
import logger from "../config/logger";

const transporter = env.SMTP_HOST && env.SMTP_USER
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    })
  : null;

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!transporter) {
    logger.info(`[EMAIL-DEV] To: ${to} | Subject: ${subject}`);
    return true;
  }
  try {
    await transporter.sendMail({ from: env.SMTP_FROM, to, subject, html });
    return true;
  } catch (err: any) {
    logger.warn(`Email delivery failed: ${err.message}`);
    return false;
  }
}

export async function sendSms(to: string, text: string): Promise<boolean> {
  if (!env.SMS_TOKEN) {
    logger.info(`[SMS-DEV] To: ${to} | Text: ${text}`);
    return true;
  }
  try {
    await axios.post(env.SMS_API_URL, {
      token: env.SMS_TOKEN,
      from: env.SMS_FROM,
      to,
      text,
    });
    return true;
  } catch (err: any) {
    logger.warn(`SMS delivery failed: ${err.message}`);
    return false;
  }
}
