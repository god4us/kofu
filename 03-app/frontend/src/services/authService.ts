import {
  clearAccessToken,
  clearSessionMarker,
  httpClient,
  HttpClientError,
  markSessionActive,
  setAccessToken,
} from "@/lib/httpClient";
import { normalizeWaNumber } from "@/lib/format";
import { cartService } from "./cartService";
import {
  type MockAuthUserRecord,
  MOCK_OTP_DEMO_CODE,
} from "./mockDb";
import {
  type ForgotPasswordInput,
  type LoginInput,
  type OtpPurpose,
  type RegisterInput,
  type ResendOtpInput,
  type ResetPasswordInput,
  type SessionUser,
  type VerifyWaOtpInput,
  ForgotPasswordInputSchema,
  LoginInputSchema,
  OtpPurposeSchema,
  RegisterInputSchema,
  ResendOtpInputSchema,
  ResetPasswordInputSchema,
  SessionUserSchema,
  VerifyWaOtpInputSchema,
} from "./schemas";
import {
  clearMockSession,
  emitSessionChange,
  isMockModeEnabled,
  readMockUsers,
  setActiveMockUser,
  toSessionUser,
  writeMockUsers,
} from "./sessionService";
import { z } from "zod";

const MOCK_OTP_STORAGE_KEY = "kofu.mock.otps.v1";
const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const MockOtpChallengeSchema = z.object({
  wa_number: z.string(),
  purpose: OtpPurposeSchema,
  code: z.string(),
  expires_at_ms: z.number(),
  resend_available_at_ms: z.number(),
  attempts: z.number().int().min(0),
});
type MockOtpChallenge = z.infer<typeof MockOtpChallengeSchema>;

export interface OtpDispatchResult {
  wa_number: string;
  masked_wa: string;
  purpose: OtpPurpose;
  expires_at: string;
  resend_available_at: string;
  dev_hint?: string;
}

export interface AuthSessionResult {
  user: SessionUser;
  clamped_messages: string[];
}

export function maskWaNumber(raw: string): string {
  const digits = normalizeWaNumber(raw);
  if (digits.length <= 6) {
    return digits;
  }
  const head = digits.slice(0, 5);
  const tail = digits.slice(-2);
  const stars = "*".repeat(Math.max(3, digits.length - 7));
  return `${head}${stars}${tail}`;
}

function readMockOtps(): MockOtpChallenge[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(MOCK_OTP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = z.array(MockOtpChallengeSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeMockOtps(challenges: MockOtpChallenge[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(MOCK_OTP_STORAGE_KEY, JSON.stringify(challenges));
  } catch {
    // Ignore storage quota issues
  }
}

function upsertMockOtp(
  waNumber: string,
  purpose: OtpPurpose,
): MockOtpChallenge {
  const now = Date.now();
  const existing = readMockOtps().filter(
    (item) => !(item.wa_number === waNumber && item.purpose === purpose),
  );
  const next: MockOtpChallenge = {
    wa_number: waNumber,
    purpose,
    code: MOCK_OTP_DEMO_CODE,
    expires_at_ms: now + OTP_EXPIRY_MS,
    resend_available_at_ms: now + OTP_RESEND_COOLDOWN_MS,
    attempts: 0,
  };
  writeMockOtps([...existing, next]);
  return next;
}

function validateMockOtpOrThrow(
  waNumber: string,
  purpose: OtpPurpose,
  otpCode: string,
): void {
  const challenges = readMockOtps();
  const idx = challenges.findIndex(
    (item) => item.wa_number === waNumber && item.purpose === purpose,
  );
  const challenge = idx >= 0 ? challenges[idx] : null;

  if (!challenge) {
    throw new HttpClientError({
      message: "Kode OTP belum diminta atau sudah kedaluwarsa. Silakan kirim ulang kode.",
      status: 422,
      code: "OTP_NOT_FOUND",
      errors: [
        {
          field: "otp_code",
          code: "OTP_NOT_FOUND",
          message: "Kode OTP tidak ditemukan. Tekan Kirim Ulang OTP.",
        },
      ],
    });
  }

  if (Date.now() > challenge.expires_at_ms) {
    throw new HttpClientError({
      message: "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode baru.",
      status: 422,
      code: "OTP_EXPIRED",
      errors: [
        {
          field: "otp_code",
          code: "OTP_EXPIRED",
          message: "Masa berlaku 5 menit telah habis. Kirim ulang OTP.",
        },
      ],
    });
  }

  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new HttpClientError({
      message: "Batas 5 percobaan salah tercapai. Silakan kirim ulang kode OTP baru.",
      status: 429,
      code: "OTP_ATTEMPTS_EXCEEDED",
      errors: [
        {
          field: "otp_code",
          code: "OTP_ATTEMPTS_EXCEEDED",
          message: "Kode hangus. Tekan Kirim Ulang OTP untuk kode baru.",
        },
      ],
    });
  }

  if (challenge.code !== otpCode) {
    const nextAttempts = challenge.attempts + 1;
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    const updated = [...challenges];
    updated[idx] = { ...challenge, attempts: nextAttempts };
    writeMockOtps(updated);
    throw new HttpClientError({
      message:
        remaining > 0
          ? `Kode OTP tidak sesuai. Sisa percobaan: ${remaining} kali.`
          : "Kode OTP hangus setelah 5 kali salah. Silakan kirim ulang kode.",
      status: 422,
      code: "OTP_INVALID",
      errors: [
        {
          field: "otp_code",
          code: "OTP_INVALID",
          message:
            remaining > 0
              ? `Kode salah. Sisa ${remaining} percobaan.`
              : "Kode hangus. Kirim ulang OTP.",
        },
      ],
    });
  }

  writeMockOtps(
    challenges.filter(
      (item) => !(item.wa_number === waNumber && item.purpose === purpose),
    ),
  );
}

function getFieldErrorsFromZod(err: z.ZodError) {
  return err.issues.map((issue) => ({
    field: issue.path.join(".") || null,
    code: "VALIDATION_ERROR",
    message: issue.message,
  }));
}

function parseOrThrow422<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new HttpClientError({
      message: result.error.issues[0]?.message ?? "Periksa kembali isian formulir Anda.",
      status: 422,
      code: "VALIDATION_ERROR",
      errors: getFieldErrorsFromZod(result.error),
    });
  }
  return result.data;
}

export function getMockOtpMeta(
  waNumber: string,
  purpose: OtpPurpose,
): { expires_at: string; resend_available_at: string } | null {
  if (!isMockModeEnabled()) return null;
  const normalized = normalizeWaNumber(waNumber);
  const found = readMockOtps().find(
    (item) => item.wa_number === normalized && item.purpose === purpose,
  );
  if (!found) return null;
  return {
    expires_at: new Date(found.expires_at_ms).toISOString(),
    resend_available_at: new Date(found.resend_available_at_ms).toISOString(),
  };
}

export const authService = {
  async register(payload: RegisterInput): Promise<OtpDispatchResult> {
    const valid = parseOrThrow422(RegisterInputSchema, payload);
    const normalizedWa = normalizeWaNumber(valid.wa_number);

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const duplicateUsername = users.find(
        (u) => u.username.toLowerCase() === valid.username.toLowerCase(),
      );
      if (duplicateUsername) {
        throw new HttpClientError({
          message: "Username ini sudah dipakai. Silakan pilih username lain.",
          status: 409,
          code: "USERNAME_EXISTS",
          errors: [
            {
              field: "username",
              code: "USERNAME_EXISTS",
              message: "Username sudah terdaftar.",
            },
          ],
        });
      }

      const duplicateWa = users.find(
        (u) => normalizeWaNumber(u.wa_number) === normalizedWa,
      );
      if (duplicateWa) {
        throw new HttpClientError({
          message: "Nomor WhatsApp ini sudah terdaftar. Silakan masuk ke akun Anda.",
          status: 409,
          code: "WA_NUMBER_EXISTS",
          errors: [
            {
              field: "wa_number",
              code: "WA_NUMBER_EXISTS",
              message: "Nomor WhatsApp sudah terdaftar.",
            },
          ],
        });
      }

      const newUser: MockAuthUserRecord = {
        id: `usr-${Date.now()}`,
        full_name: valid.full_name,
        username: valid.username,
        wa_number: normalizedWa,
        role: "MEMBER",
        lifetime_spend: 0,
        avatar_url: null,
        wa_promo_opt_in: valid.wa_promo_opt_in ?? true,
        status: "PENDING_WA_VERIFICATION",
        demo_secret: valid.password,
      };
      writeMockUsers([...users, newUser]);

      const challenge = upsertMockOtp(normalizedWa, "REGISTER_VERIFY");
      return {
        wa_number: normalizedWa,
        masked_wa: maskWaNumber(normalizedWa),
        purpose: "REGISTER_VERIFY",
        expires_at: new Date(challenge.expires_at_ms).toISOString(),
        resend_available_at: new Date(challenge.resend_available_at_ms).toISOString(),
        dev_hint: MOCK_OTP_DEMO_CODE,
      };
    }

    const response = await httpClient.post<{
      wa_number?: string;
      wa_number_masked?: string;
      expires_in_seconds?: number;
      resend_cooldown_seconds?: number;
    }>("/auth/register", {
      ...valid,
      wa_number: normalizedWa,
    });
    if (!response.data) {
      throw new HttpClientError({
        message: "Respons server tidak lengkap.",
        status: 502,
        code: "INVALID_RESPONSE",
      });
    }
    const nowMs = Date.now();
    return {
      wa_number: response.data.wa_number ?? normalizedWa,
      masked_wa: response.data.wa_number_masked ?? maskWaNumber(normalizedWa),
      purpose: "REGISTER_VERIFY",
      expires_at: new Date(
        nowMs + (response.data.expires_in_seconds ?? 300) * 1000,
      ).toISOString(),
      resend_available_at: new Date(
        nowMs + (response.data.resend_cooldown_seconds ?? 60) * 1000,
      ).toISOString(),
    };
  },

  async verifyWaOtp(payload: VerifyWaOtpInput): Promise<AuthSessionResult> {
    const valid = parseOrThrow422(VerifyWaOtpInputSchema, payload);
    const normalizedWa = normalizeWaNumber(valid.wa_number);

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const idx = users.findIndex(
        (u) => normalizeWaNumber(u.wa_number) === normalizedWa,
      );
      if (idx < 0) {
        throw new HttpClientError({
          message: "Akun dengan nomor WhatsApp ini tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const existingUser = users[idx];
      if (!existingUser) {
        throw new HttpClientError({
          message: "Akun dengan nomor WhatsApp ini tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      validateMockOtpOrThrow(normalizedWa, "REGISTER_VERIFY", valid.otp_code);

      const updatedUser: MockAuthUserRecord = {
        ...existingUser,
        status: "ACTIVE",
      };
      const updatedUsers = [...users];
      updatedUsers[idx] = updatedUser;
      writeMockUsers(updatedUsers);

      setActiveMockUser(updatedUser);
      const mergeResult = await cartService.mergeGuestCart();

      return {
        user: toSessionUser(updatedUser),
        clamped_messages: mergeResult.clamped_messages,
      };
    }

    const response = await httpClient.post<{
      access_token?: string;
      user?: unknown;
    }>("/auth/verify-wa-otp", {
      wa_number: normalizedWa,
      otp_code: valid.otp_code,
    });
    if (response.data?.access_token) {
      setAccessToken(response.data.access_token);
      markSessionActive();
    }
    const user = SessionUserSchema.parse(response.data?.user ?? response.data);
    emitSessionChange();
    const mergeResult = await cartService.mergeGuestCart();
    return {
      user,
      clamped_messages: mergeResult.clamped_messages,
    };
  },

  async resendOtp(payload: ResendOtpInput): Promise<OtpDispatchResult> {
    const valid = parseOrThrow422(ResendOtpInputSchema, payload);
    const normalizedWa = normalizeWaNumber(valid.wa_number);

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const exists = users.find(
        (u) => normalizeWaNumber(u.wa_number) === normalizedWa,
      );
      if (!exists) {
        throw new HttpClientError({
          message: "Nomor WhatsApp tidak terdaftar.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const existing = readMockOtps().find(
        (item) =>
          item.wa_number === normalizedWa && item.purpose === valid.purpose,
      );
      if (existing && Date.now() < existing.resend_available_at_ms) {
        const waitSec = Math.ceil(
          (existing.resend_available_at_ms - Date.now()) / 1000,
        );
        throw new HttpClientError({
          message: `Tunggu ${waitSec} detik sebelum mengirim ulang kode OTP.`,
          status: 429,
          code: "OTP_COOLDOWN",
        });
      }

      const challenge = upsertMockOtp(normalizedWa, valid.purpose);
      return {
        wa_number: normalizedWa,
        masked_wa: maskWaNumber(normalizedWa),
        purpose: valid.purpose,
        expires_at: new Date(challenge.expires_at_ms).toISOString(),
        resend_available_at: new Date(challenge.resend_available_at_ms).toISOString(),
        dev_hint: MOCK_OTP_DEMO_CODE,
      };
    }

    const backendPurpose =
      valid.purpose === "REGISTER_VERIFY" ? "REGISTER" : "RESET_PASSWORD";
    const response = await httpClient.post<{
      wa_number?: string;
      wa_number_masked?: string;
      expires_in_seconds?: number;
      resend_cooldown_seconds?: number;
    }>("/auth/resend-otp", {
      wa_number: normalizedWa,
      purpose: backendPurpose,
    });
    if (!response.data) {
      throw new HttpClientError({
        message: "Gagal mengirim ulang kode OTP.",
        status: 502,
        code: "INVALID_RESPONSE",
      });
    }
    const nowMs = Date.now();
    return {
      wa_number: response.data.wa_number ?? normalizedWa,
      masked_wa: response.data.wa_number_masked ?? maskWaNumber(normalizedWa),
      purpose: valid.purpose,
      expires_at: new Date(
        nowMs + (response.data.expires_in_seconds ?? 300) * 1000,
      ).toISOString(),
      resend_available_at: new Date(
        nowMs + (response.data.resend_cooldown_seconds ?? 60) * 1000,
      ).toISOString(),
    };
  },

  async login(payload: LoginInput): Promise<AuthSessionResult> {
    const valid = parseOrThrow422(LoginInputSchema, payload);
    const trimmed = valid.identifier.trim();
    const isPhoneInput = /^\+?\d+$/.test(trimmed.replace(/[\s-]/g, ""));
    const normalizedInputWa = isPhoneInput ? normalizeWaNumber(trimmed) : "";

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const user = users.find((item) =>
        isPhoneInput
          ? normalizeWaNumber(item.wa_number) === normalizedInputWa
          : item.username.toLowerCase() === trimmed.toLowerCase(),
      );

      if (!user || user.demo_secret !== valid.password) {
        throw new HttpClientError({
          message: "Username/Nomor WhatsApp atau password tidak sesuai.",
          status: 401,
          code: "INVALID_CREDENTIALS",
        });
      }

      if (user.status === "PENDING_WA_VERIFICATION") {
        const challenge = upsertMockOtp(user.wa_number, "REGISTER_VERIFY");
        throw new HttpClientError({
          message: "Akun Anda belum menyelesaikan verifikasi WhatsApp OTP.",
          status: 403,
          code: "WA_VERIFICATION_REQUIRED",
          errors: [
            {
              field: "wa_number",
              code: user.wa_number,
              message: new Date(challenge.expires_at_ms).toISOString(),
            },
          ],
        });
      }

      setActiveMockUser(user);

      let clampedMessages: string[] = [];
      if (user.role === "MEMBER" || user.role === "MEMBER_VIP") {
        const mergeResult = await cartService.mergeGuestCart();
        clampedMessages = mergeResult.clamped_messages;
      }

      return {
        user: toSessionUser(user),
        clamped_messages: clampedMessages,
      };
    }

    const response = await httpClient.post<{
      access_token?: string;
      user?: unknown;
    }>("/auth/login", {
      identifier: isPhoneInput ? normalizedInputWa : trimmed.toLowerCase(),
      password: valid.password,
    });
    if (response.data?.access_token) {
      setAccessToken(response.data.access_token);
      markSessionActive();
    }
    const user = SessionUserSchema.parse(response.data?.user ?? response.data);
    emitSessionChange();
    let clampedMessages: string[] = [];
    if (user.role === "MEMBER" || user.role === "MEMBER_VIP") {
      const mergeResult = await cartService.mergeGuestCart();
      clampedMessages = mergeResult.clamped_messages;
    }
    return {
      user,
      clamped_messages: clampedMessages,
    };
  },

  async forgotPassword(payload: ForgotPasswordInput): Promise<OtpDispatchResult> {
    const valid = parseOrThrow422(ForgotPasswordInputSchema, payload);
    const trimmed = valid.identifier.trim();
    const isPhoneInput = /^\+?\d+$/.test(trimmed.replace(/[\s-]/g, ""));
    const normalizedInputWa = isPhoneInput ? normalizeWaNumber(trimmed) : "";

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const user = users.find((item) =>
        isPhoneInput
          ? normalizeWaNumber(item.wa_number) === normalizedInputWa
          : item.username.toLowerCase() === trimmed.toLowerCase(),
      );

      if (!user) {
        throw new HttpClientError({
          message: "Akun dengan username atau nomor WhatsApp tersebut tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
          errors: [
            {
              field: "identifier",
              code: "ACCOUNT_NOT_FOUND",
              message: "Pastikan username atau nomor WhatsApp sudah terdaftar.",
            },
          ],
        });
      }

      const existing = readMockOtps().find(
        (item) =>
          item.wa_number === user.wa_number &&
          item.purpose === "RESET_PASSWORD",
      );
      if (existing && Date.now() < existing.resend_available_at_ms) {
        const waitSec = Math.ceil(
          (existing.resend_available_at_ms - Date.now()) / 1000,
        );
        throw new HttpClientError({
          message: `Tunggu ${waitSec} detik sebelum meminta kode OTP kembali.`,
          status: 429,
          code: "OTP_COOLDOWN",
        });
      }

      const challenge = upsertMockOtp(user.wa_number, "RESET_PASSWORD");
      return {
        wa_number: user.wa_number,
        masked_wa: maskWaNumber(user.wa_number),
        purpose: "RESET_PASSWORD",
        expires_at: new Date(challenge.expires_at_ms).toISOString(),
        resend_available_at: new Date(challenge.resend_available_at_ms).toISOString(),
        dev_hint: MOCK_OTP_DEMO_CODE,
      };
    }

    const response = await httpClient.post<OtpDispatchResult>(
      "/auth/forgot-password",
      { identifier: isPhoneInput ? normalizedInputWa : trimmed.toLowerCase() },
    );
    if (!response.data) {
      throw new HttpClientError({
        message: "Gagal mengirim kode OTP pemulihan.",
        status: 502,
        code: "INVALID_RESPONSE",
      });
    }
    return response.data;
  },

  async resetPassword(payload: ResetPasswordInput): Promise<void> {
    const valid = parseOrThrow422(ResetPasswordInputSchema, payload);
    const normalizedWa = normalizeWaNumber(valid.wa_number);

    if (isMockModeEnabled()) {
      const users = readMockUsers();
      const idx = users.findIndex(
        (u) => normalizeWaNumber(u.wa_number) === normalizedWa,
      );
      if (idx < 0) {
        throw new HttpClientError({
          message: "Akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const existingUser = users[idx];
      if (!existingUser) {
        throw new HttpClientError({
          message: "Akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      validateMockOtpOrThrow(normalizedWa, "RESET_PASSWORD", valid.otp_code);

      const updatedUsers = [...users];
      updatedUsers[idx] = {
        ...existingUser,
        demo_secret: valid.new_password,
        status: "ACTIVE",
      };
      writeMockUsers(updatedUsers);
      clearMockSession();
      return;
    }

    await httpClient.post("/auth/reset-password", {
      wa_number: normalizedWa,
      otp_code: valid.otp_code,
      new_password: valid.new_password,
    });
    clearAccessToken();
    clearSessionMarker();
  },

  async logout(): Promise<void> {
    if (isMockModeEnabled()) {
      clearMockSession();
      return;
    }
    try {
      await httpClient.post("/auth/logout");
    } finally {
      clearAccessToken();
      clearSessionMarker();
      clearMockSession();
    }
  },
};
