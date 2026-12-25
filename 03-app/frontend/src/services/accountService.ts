import { httpClient, HttpClientError } from "@/lib/httpClient";
import { normalizeWaNumber } from "@/lib/format";
import {
  MOCK_ADDRESS_SEEDS,
  MOCK_SHIPPING_DESTINATIONS,
  readMockSettings,
} from "./mockDb";
import {
  type Address,
  type AddressInput,
  type ChangePasswordInput,
  type ShippingDestination,
  type UpdateProfileInput,
  type UserProfile,
  AddressInputSchema,
  AddressSchema,
  ChangePasswordInputSchema,
  ShippingDestinationSchema,
  UpdateProfileInputSchema,
  UserProfileSchema,
} from "./schemas";
import {
  emitSessionChange,
  getStoredMockSession,
  isMockModeEnabled,
  readMockUsers,
  writeMockUsers,
} from "./sessionService";
import { z } from "zod";

const MOCK_ADDRESSES_STORAGE_KEY = "kofu.mock.addresses.v1";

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

function readAllMockAddresses(): Address[] {
  if (typeof window === "undefined") {
    return [...MOCK_ADDRESS_SEEDS];
  }
  try {
    const raw = window.localStorage.getItem(MOCK_ADDRESSES_STORAGE_KEY);
    if (!raw) {
      return [...MOCK_ADDRESS_SEEDS];
    }
    const parsed = z.array(AddressSchema).safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return [...MOCK_ADDRESS_SEEDS];
    }
    return parsed.data;
  } catch {
    return [...MOCK_ADDRESS_SEEDS];
  }
}

function writeAllMockAddresses(addresses: Address[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      MOCK_ADDRESSES_STORAGE_KEY,
      JSON.stringify(addresses),
    );
  } catch {
    // Ignore storage quota issues
  }
}

function requireMemberSession() {
  const session = getStoredMockSession();
  if (session.role === "GUEST" || !session.user) {
    throw new HttpClientError({
      message: "Silakan masuk terlebih dahulu untuk mengakses halaman ini.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  if (session.role === "ADMIN") {
    throw new HttpClientError({
      message: "Akun Admin tidak dapat mengakses fitur profil dan alamat belanja pelanggan.",
      status: 403,
      code: "ADMIN_CANNOT_TRANSACT",
    });
  }
  return session.user;
}

function sortAddresses(list: Address[]): Address[] {
  return [...list].sort((a, b) => {
    if (a.is_default !== b.is_default) {
      return a.is_default ? -1 : 1;
    }
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  });
}

export const accountService = {
  async getProfile(): Promise<UserProfile> {
    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const users = readMockUsers();
      const latest = users.find((item) => item.id === user.id);
      const source = latest ?? user;
      return {
        id: source.id,
        full_name: source.full_name,
        username: source.username,
        wa_number: source.wa_number,
        role: source.role,
        wa_promo_opt_in: source.wa_promo_opt_in,
        lifetime_spend: source.lifetime_spend,
        vip_threshold_amount: readMockSettings().vip_threshold_amount,
        avatar_url: source.avatar_url,
      };
    }

    const response = await httpClient.get<unknown>("/me");
    return UserProfileSchema.parse(response.data);
  },

  async updateProfile(input: UpdateProfileInput): Promise<UserProfile> {
    const valid = parseOrThrow422(UpdateProfileInputSchema, input);

    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const users = readMockUsers();
      const idx = users.findIndex((item) => item.id === user.id);
      if (idx < 0) {
        throw new HttpClientError({
          message: "Data akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const current = users[idx];
      if (!current) {
        throw new HttpClientError({
          message: "Data akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const updatedUser = {
        ...current,
        full_name: valid.full_name,
        wa_promo_opt_in: valid.wa_promo_opt_in,
      };
      const updatedUsers = [...users];
      updatedUsers[idx] = updatedUser;
      writeMockUsers(updatedUsers);
      emitSessionChange();

      return {
        id: updatedUser.id,
        full_name: updatedUser.full_name,
        username: updatedUser.username,
        wa_number: updatedUser.wa_number,
        role: updatedUser.role,
        wa_promo_opt_in: updatedUser.wa_promo_opt_in,
        lifetime_spend: updatedUser.lifetime_spend,
        vip_threshold_amount: readMockSettings().vip_threshold_amount,
        avatar_url: updatedUser.avatar_url,
      };
    }

    const response = await httpClient.patch<unknown>("/me", valid);
    emitSessionChange();
    return UserProfileSchema.parse(response.data);
  },

  async changePassword(input: ChangePasswordInput): Promise<void> {
    const valid = parseOrThrow422(ChangePasswordInputSchema, input);

    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const users = readMockUsers();
      const idx = users.findIndex((item) => item.id === user.id);
      if (idx < 0) {
        throw new HttpClientError({
          message: "Data akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      const current = users[idx];
      if (!current) {
        throw new HttpClientError({
          message: "Data akun tidak ditemukan.",
          status: 404,
          code: "ACCOUNT_NOT_FOUND",
        });
      }

      if (current.demo_secret !== valid.current_password) {
        throw new HttpClientError({
          message: "Password saat ini tidak sesuai.",
          status: 422,
          code: "INVALID_CURRENT_PASSWORD",
          errors: [
            {
              field: "current_password",
              code: "INVALID_CURRENT_PASSWORD",
              message: "Password saat ini salah.",
            },
          ],
        });
      }

      if (valid.current_password === valid.new_password) {
        throw new HttpClientError({
          message: "Password baru tidak boleh sama dengan password saat ini.",
          status: 422,
          code: "PASSWORD_UNCHANGED",
          errors: [
            {
              field: "new_password",
              code: "PASSWORD_UNCHANGED",
              message: "Gunakan kombinasi password baru yang berbeda.",
            },
          ],
        });
      }

      const updatedUsers = [...users];
      updatedUsers[idx] = {
        ...current,
        demo_secret: valid.new_password,
      };
      writeMockUsers(updatedUsers);
      return;
    }

    await httpClient.patch("/me/password", valid);
  },

  async getAddresses(): Promise<Address[]> {
    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const all = readAllMockAddresses();
      return sortAddresses(all.filter((item) => item.user_id === user.id));
    }

    const response = await httpClient.get<unknown>("/me/addresses");
    return sortAddresses(z.array(AddressSchema).parse(response.data));
  },

  async createAddress(input: AddressInput): Promise<Address> {
    const valid = parseOrThrow422(AddressInputSchema, input);
    const normalizedPhone = normalizeWaNumber(valid.phone);

    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const all = readAllMockAddresses();
      const userExisting = all.filter((item) => item.user_id === user.id);
      const shouldBeDefault = valid.is_default || userExisting.length === 0;
      const nowIso = new Date().toISOString();

      const nextAll = shouldBeDefault
        ? all.map((item) =>
            item.user_id === user.id ? { ...item, is_default: false } : item,
          )
        : all;

      const created: Address = {
        ...valid,
        phone: normalizedPhone,
        is_default: shouldBeDefault,
        id: `addr-${Date.now()}`,
        user_id: user.id,
        created_at: nowIso,
        updated_at: nowIso,
      };

      writeAllMockAddresses([...nextAll, created]);
      return created;
    }

    const response = await httpClient.post<unknown>("/me/addresses", {
      ...valid,
      phone: normalizedPhone,
    });
    return AddressSchema.parse(response.data);
  },

  async updateAddress(id: string, input: AddressInput): Promise<Address> {
    const valid = parseOrThrow422(AddressInputSchema, input);
    const normalizedPhone = normalizeWaNumber(valid.phone);

    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const all = readAllMockAddresses();
      const existing = all.find(
        (item) => item.id === id && item.user_id === user.id,
      );
      if (!existing) {
        throw new HttpClientError({
          message: "Alamat tidak ditemukan.",
          status: 404,
          code: "ADDRESS_NOT_FOUND",
        });
      }

      const nowIso = new Date().toISOString();
      const updatedAddress: Address = {
        ...existing,
        ...valid,
        phone: normalizedPhone,
        updated_at: nowIso,
      };

      const nextAll = all.map((item) => {
        if (item.user_id !== user.id) return item;
        if (item.id === id) return updatedAddress;
        if (valid.is_default) return { ...item, is_default: false };
        return item;
      });

      writeAllMockAddresses(nextAll);
      return updatedAddress;
    }

    const response = await httpClient.patch<unknown>(
      `/me/addresses/${encodeURIComponent(id)}`,
      {
        ...valid,
        phone: normalizedPhone,
      },
    );
    return AddressSchema.parse(response.data);
  },

  async deleteAddress(id: string): Promise<void> {
    if (isMockModeEnabled()) {
      const user = requireMemberSession();
      const all = readAllMockAddresses();
      const target = all.find(
        (item) => item.id === id && item.user_id === user.id,
      );
      if (!target) {
        throw new HttpClientError({
          message: "Alamat tidak ditemukan.",
          status: 404,
          code: "ADDRESS_NOT_FOUND",
        });
      }

      const remaining = all.filter((item) => item.id !== id);
      if (target.is_default) {
        const firstOtherIdx = remaining.findIndex(
          (item) => item.user_id === user.id,
        );
        const firstOther = firstOtherIdx >= 0 ? remaining[firstOtherIdx] : undefined;
        if (firstOther) {
          remaining[firstOtherIdx] = {
            ...firstOther,
            is_default: true,
          };
        }
      }
      writeAllMockAddresses(remaining);
      return;
    }

    await httpClient.delete(`/me/addresses/${encodeURIComponent(id)}`);
  },

  async searchDestinations(query: string): Promise<ShippingDestination[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return [];
    }

    if (isMockModeEnabled()) {
      const lowered = trimmed.toLowerCase();
      return MOCK_SHIPPING_DESTINATIONS.filter(
        (dest) =>
          dest.district_name.toLowerCase().includes(lowered) ||
          dest.city_name.toLowerCase().includes(lowered) ||
          dest.province_name.toLowerCase().includes(lowered) ||
          dest.postal_code.includes(lowered),
      );
    }

    const response = await httpClient.get<unknown>(
      `/shipping/destinations?q=${encodeURIComponent(trimmed)}`,
    );
    return z.array(ShippingDestinationSchema).parse(response.data);
  },
};
