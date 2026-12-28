import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    CLIENT_URL: z.url().default("http://localhost:3000"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    REDIS_URL: z.string().min(1, "REDIS_URL is required"),

    GEMINI_API_KEY: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().optional(),
    ),
    GEMINI_MODEL: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().default("gemini-3.5-flash-lite"),
    ),
    GEMINI_TIMEOUT_MS: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.coerce.number().int().positive().default(12_000),
    ),
    AI_ASSISTANT_ENABLED: z.preprocess(
      (v) =>
        typeof v === "string" && v.trim() === ""
          ? undefined
          : typeof v === "string"
            ? v.trim().toLowerCase()
            : v,
      z
        .enum(["true", "false"])
        .default("true")
        .transform((v) => v === "true"),
    ),

    ACCESS_TOKEN_SECRET: z
      .string()
      .min(16, "ACCESS_TOKEN_SECRET must be at least 16 chars"),
    ACCESS_TOKEN_EXPIRES_IN: z.string().default("1h"),
    REFRESH_TOKEN_SECRET: z
      .string()
      .min(16, "REFRESH_TOKEN_SECRET must be at least 16 chars"),
    REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
    RESET_TOKEN_SECRET: z
      .string()
      .min(16)
      .default("change-this-reset-secret-key-dev"),
    QR_HMAC_SECRET: z
      .string()
      .min(16)
      .default("change-this-qr-hmac-secret-key-dev"),
    SEPAY_QR_BASE_URL: z.string().default("https://qr.sepay.vn/img"),
    SEPAY_ACCOUNT_NUMBER: z.string().optional(),
    SEPAY_BANK_CODE: z.string().optional(),
    SEPAY_ACCOUNT_NAME: z.string().default("DATSANVN PLATFORM"),
    SEPAY_WEBHOOK_SECRET: z.string().optional(),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default("ap-southeast-1"),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    S3_BUCKET_NAME: z.string().default("sports-uploads"),
    S3_PUBLIC_BASE_URL: z.string().optional(),
    S3_PUBLIC_URL_INCLUDE_BUCKET: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .enum(["true", "false"])
        .default("true")
        .transform((v) => v === "true"),
    ),
    MAIL_USER: z.string().optional(),
    MAIL_PASS: z.string().optional(),
    BREVO_API_KEY: z.string().optional(),
    BREVO_SENDER_EMAIL: z.string().optional(),
    BREVO_SENDER_NAME: z.string().default("DatSanVN"),
    ENABLE_SANDBOX_PAYMENT: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .enum(["true", "false"])
        .optional()
        .transform((v) => (v === undefined ? undefined : v === "true")),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (data.RESET_TOKEN_SECRET === "change-this-reset-secret-key-dev") {
        ctx.addIssue({
          code: "custom",
          path: ["RESET_TOKEN_SECRET"],
          message: "Bắt buộc cấu hình RESET_TOKEN_SECRET riêng trên production",
        });
      }
      if (data.QR_HMAC_SECRET === "change-this-qr-hmac-secret-key-dev") {
        ctx.addIssue({
          code: "custom",
          path: ["QR_HMAC_SECRET"],
          message: "Bắt buộc cấu hình QR_HMAC_SECRET riêng trên production",
        });
      }
      if (!data.SEPAY_WEBHOOK_SECRET || data.SEPAY_WEBHOOK_SECRET.length < 16) {
        ctx.addIssue({
          code: "custom",
          path: ["SEPAY_WEBHOOK_SECRET"],
          message:
            "Bắt buộc cấu hình SEPAY_WEBHOOK_SECRET (>= 16 ký tự) trên production",
        });
      }
      if (!data.SEPAY_ACCOUNT_NUMBER || !data.SEPAY_BANK_CODE) {
        ctx.addIssue({
          code: "custom",
          path: ["SEPAY_ACCOUNT_NUMBER"],
          message:
            "Bắt buộc cấu hình SEPAY_ACCOUNT_NUMBER và SEPAY_BANK_CODE trên production",
        });
      }
      if (data.ENABLE_SANDBOX_PAYMENT === true) {
        ctx.addIssue({
          code: "custom",
          path: ["ENABLE_SANDBOX_PAYMENT"],
          message: "Cấm bật ENABLE_SANDBOX_PAYMENT trên môi trường production",
        });
      }
      const prodSecrets = [
        ["ACCESS_TOKEN_SECRET", data.ACCESS_TOKEN_SECRET],
        ["REFRESH_TOKEN_SECRET", data.REFRESH_TOKEN_SECRET],
        ["RESET_TOKEN_SECRET", data.RESET_TOKEN_SECRET],
        ["QR_HMAC_SECRET", data.QR_HMAC_SECRET],
        ["SEPAY_WEBHOOK_SECRET", data.SEPAY_WEBHOOK_SECRET ?? ""],
      ] as const;
      for (const [key, value] of prodSecrets) {
        if (value.length < 32) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} bắt buộc có độ dài tối thiểu 32 ký tự trên production`,
          });
        }
      }
    }
  });

const parseResult = envSchema.safeParse(process.env);

if (!parseResult.success) {
  console.error("Invalid environment variables in .env:");
  console.error(z.flattenError(parseResult.error).fieldErrors);
  process.exit(1);
}

export const envConfig = parseResult.data;
export type EnvConfigType = z.infer<typeof envSchema>;
