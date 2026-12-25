import {
  clearSessionMarker,
  getAccessToken,
  hasSessionMarker,
  httpClient,
  tryRefreshAccessToken,
} from "@/lib/httpClient";
import {
  type MockAuthUserRecord,
  MOCK_AUTH_USER_SEEDS,
  MOCK_ROLE_USERS,
} from "./mockDb";
import {
  type SessionUser,
  type UserRole,
  AccountStatusSchema,
  SessionUserSchema,
  UserRoleSchema,
} from "./schemas";
import { z } from "zod";

const MOCK_ROLE_STORAGE_KEY = "kofu.mock.role.v1";
const MOCK_ACTIVE_USER_ID_KEY = "kofu.mock.activeUserId.v1";
const MOCK_USERS_STORAGE_KEY = "kofu.mock.users.v1";
const SESSION_EVENT_NAME = "kofu:session-change";

const MockUserRecordSchema = SessionUserSchema.extend({
  status: AccountStatusSchema,
  demo_secret: z.string(),
});

export function isMockModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_MOCK === "true";
}

export interface SessionSnapshot {
  role: UserRole;
  user: SessionUser | null;
}

export function emitSessionChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_EVENT_NAME));
  }
}

export function toSessionUser(record: MockAuthUserRecord): SessionUser {
  return {
    id: record.id,
    full_name: record.full_name,
    username: record.username,
    wa_number: record.wa_number,
    role: record.role,
    lifetime_spend: record.lifetime_spend,
    avatar_url: record.avatar_url,
    wa_promo_opt_in: record.wa_promo_opt_in,
  };
}

export function readMockUsers(): MockAuthUserRecord[] {
  if (typeof window === "undefined") {
    return [...MOCK_AUTH_USER_SEEDS];
  }
  try {
    const raw = window.localStorage.getItem(MOCK_USERS_STORAGE_KEY);
    if (!raw) {
      return [...MOCK_AUTH_USER_SEEDS];
    }
    const parsed = z.array(MockUserRecordSchema).safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.length === 0) {
      return [...MOCK_AUTH_USER_SEEDS];
    }
    return parsed.data;
  } catch {
    return [...MOCK_AUTH_USER_SEEDS];
  }
}

export function writeMockUsers(users: MockAuthUserRecord[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(MOCK_USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota issues in private browsing
  }
}

function readStoredMockRole(): UserRole {
  if (typeof window === "undefined") {
    return "GUEST";
  }
  try {
    const raw = window.localStorage.getItem(MOCK_ROLE_STORAGE_KEY);
    const parsed = UserRoleSchema.safeParse(raw);
    return parsed.success ? parsed.data : "GUEST";
  } catch {
    return "GUEST";
  }
}

function readStoredActiveUserId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(MOCK_ACTIVE_USER_ID_KEY);
  } catch {
    return null;
  }
}

export function getStoredMockSession(): SessionSnapshot {
  const role = readStoredMockRole();
  if (role === "GUEST") {
    return { role: "GUEST", user: null };
  }

  const users = readMockUsers();
  const activeUserId = readStoredActiveUserId();
  if (activeUserId) {
    const found = users.find(
      (item) => item.id === activeUserId && item.status === "ACTIVE",
    );
    if (found) {
      return { role: found.role, user: toSessionUser(found) };
    }
  }

  const fallbackByRole = users.find(
    (item) => item.role === role && item.status === "ACTIVE",
  );
  if (fallbackByRole) {
    return { role: fallbackByRole.role, user: toSessionUser(fallbackByRole) };
  }

  return {
    role,
    user: MOCK_ROLE_USERS[role] ?? null,
  };
}

export function setActiveMockUser(record: MockAuthUserRecord): SessionSnapshot {
  if (!isMockModeEnabled()) {
    return { role: "GUEST", user: null };
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MOCK_ROLE_STORAGE_KEY, record.role);
      window.localStorage.setItem(MOCK_ACTIVE_USER_ID_KEY, record.id);
    } catch {
      // Ignore storage quota issues in private browsing
    }
  }
  emitSessionChange();
  return {
    role: record.role,
    user: toSessionUser(record),
  };
}

export function clearMockSession(): SessionSnapshot {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MOCK_ROLE_STORAGE_KEY, "GUEST");
      window.localStorage.removeItem(MOCK_ACTIVE_USER_ID_KEY);
    } catch {
      // Ignore storage quota issues in private browsing
    }
  }
  emitSessionChange();
  return { role: "GUEST", user: null };
}

export function setMockRole(role: UserRole): SessionSnapshot {
  if (!isMockModeEnabled()) {
    return { role: "GUEST", user: null };
  }
  if (role === "GUEST") {
    return clearMockSession();
  }
  const users = readMockUsers();
  const targetUser = users.find(
    (item) => item.role === role && item.status === "ACTIVE",
  );
  if (targetUser) {
    return setActiveMockUser(targetUser);
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MOCK_ROLE_STORAGE_KEY, role);
      window.localStorage.removeItem(MOCK_ACTIVE_USER_ID_KEY);
    } catch {
      // Ignore storage quota issues in private browsing
    }
  }
  emitSessionChange();
  return {
    role,
    user: MOCK_ROLE_USERS[role] ?? null,
  };
}

export function subscribeSessionChange(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === MOCK_ROLE_STORAGE_KEY ||
      event.key === MOCK_ACTIVE_USER_ID_KEY ||
      event.key === MOCK_USERS_STORAGE_KEY
    ) {
      callback();
    }
  };
  window.addEventListener(SESSION_EVENT_NAME, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT_NAME, callback);
    window.removeEventListener("storage", onStorage);
  };
}

export const sessionService = {
  async getCurrentSession(): Promise<SessionSnapshot> {
    if (isMockModeEnabled()) {
      return getStoredMockSession();
    }
    try {
      if (!getAccessToken()) {
        if (!hasSessionMarker()) {
          return { role: "GUEST", user: null };
        }
        const refreshed = await tryRefreshAccessToken();
        if (!refreshed) {
          return { role: "GUEST", user: null };
        }
      }
      const response = await httpClient.get<unknown>("/me");
      const parsed = SessionUserSchema.safeParse(response.data);
      if (!parsed.success) {
        clearSessionMarker();
        return { role: "GUEST", user: null };
      }
      return { role: parsed.data.role, user: parsed.data };
    } catch {
      return { role: "GUEST", user: null };
    }
  },
  switchMockRole(role: UserRole): SessionSnapshot {
    return setMockRole(role);
  },
};
