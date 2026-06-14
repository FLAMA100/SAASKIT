import { env, features } from "@/env";
import { logger } from "@/lib/logger";
import nodemailer from "nodemailer";
import { Resend } from "resend";

/**
 * Email transport with three-tier fallback.
 *
 * 1. RESEND_API_KEY set       → Resend (production-grade)
 * 2. NODE_ENV=development     → SMTP to Mailpit at localhost:1025 (or fallback to console)
 * 3. NODE_ENV=production      → throws, never silently drop production mail
 *
 * Mailpit shows received emails at http://localhost:8025 — a great demo
 * experience without needing to sign up for Resend.
 */

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

let resendClient: Resend | null = null;
let smtpTransporter: nodemailer.Transporter | null = null;

function getResend(): Resend {
  if (!resendClient) {
    if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY required");
    resendClient = new Resend(env.RESEND_API_KEY);
  }
  return resendClient;
}

function getSmtp(): nodemailer.Transporter {
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host: "localhost",
      port: 1025,
      secure: false,
      ignoreTLS: true,
    });
  }
  return smtpTransporter;
}

export async function sendEmail({ to, subject, html, text }: SendEmailParams): Promise<void> {
  const log = logger.child({ to, subject });

  // Tier 1 — Resend (production-grade transactional)
  if (features.email) {
    try {
      const result = await getResend().emails.send({
        from: env.EMAIL_FROM,
        to,
        subject,
        html,
        text: text ?? stripHtml(html),
      });
      if (result.error) throw new Error(result.error.message);
      log.info({ provider: "resend", id: result.data?.id }, "email.sent");
      return;
    } catch (err) {
      log.error({ err, provider: "resend" }, "email.send_failed");
      throw err;
    }
  }

  // Tier 2 — SMTP (Mailpit in dev). Try, but don't fail if Mailpit isn't running.
  if (env.NODE_ENV === "development") {
    try {
      const info = await getSmtp().sendMail({
        from: env.EMAIL_FROM,
        to,
        subject,
        html,
        text: text ?? stripHtml(html),
      });
      log.info({ provider: "smtp", messageId: info.messageId }, "email.sent");
      return;
    } catch (err) {
      // Mailpit not running — fall through to console.
      log.warn({ err: (err as Error).message }, "email.smtp_unavailable_falling_back_to_console");
    }

    // Tier 3 — Console (last-resort dev fallback)
    log.info(
      {
        provider: "console",
        to,
        subject,
        // Only log first 300 chars so terminal isn't flooded.
        body: stripHtml(html).slice(0, 300),
      },
      "email.dev_console",
    );
    return;
  }

  // Production with no email provider configured — fail loudly.
  throw new Error(
    "Email send failed: RESEND_API_KEY is not configured. Set it in your environment to send transactional email.",
  );
}

/** Strip HTML tags for the text fallback. Crude but sufficient. */
function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
