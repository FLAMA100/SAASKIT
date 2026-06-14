import { env } from "@/env";
import pino from "pino";

/**
 * Structured logger.
 *
 * Production: newline-delimited JSON for log aggregators (Datadog, Axiom, etc.).
 * Development: pretty-printed with timestamps and colour.
 *
 * Sensitive fields are auto-redacted across all calls — even if a developer
 * forgets and logs an entire user/session/key object.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "password",
      "*.password",
      "token",
      "*.token",
      "keyHash",
      "*.keyHash",
      "apiKey",
      "*.apiKey",
      "secret",
      "*.secret",
      "authorization",
      "*.authorization",
      "headers.cookie",
      "headers.authorization",
      "*.headers.cookie",
      "*.headers.authorization",
    ],
    censor: "[REDACTED]",
  },
  base: { service: "saaskit" },
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(env.NODE_ENV === "development" && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "HH:MM:ss",
        ignore: "pid,hostname,service",
      },
    },
  }),
});
