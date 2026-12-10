import "server-only";
import { z } from "zod";

const serverSchema = z.object({
  DOJAH_SECRET_KEY: z.string().optional(),
  DOJAH_WEBHOOK_SECRET: z.string().optional(),
  DOJAH_APP_ID: z.string().optional(),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional()
});

export const serverEnv = serverSchema.parse({
  DOJAH_SECRET_KEY: process.env.DOJAH_SECRET_KEY,
  DOJAH_WEBHOOK_SECRET: process.env.DOJAH_WEBHOOK_SECRET,
  DOJAH_APP_ID: process.env.DOJAH_APP_ID,
  PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY,
  PAYSTACK_WEBHOOK_SECRET: process.env.PAYSTACK_WEBHOOK_SECRET,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL
});

export function requireEnv(name: keyof typeof serverEnv): string {
  const value = serverEnv[name];
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}