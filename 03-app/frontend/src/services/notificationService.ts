import { httpClient } from "@/lib/httpClient";
import { buildMockNotifications } from "./mockDb";
import {
  type NotificationItem,
  type NotificationList,
  type NotificationType,
  type UserRole,
  NotificationItemSchema,
  NotificationListSchema,
} from "./schemas";
import { mapLiveNotifications } from "./liveMappers";
import { getStoredMockSession, isMockModeEnabled } from "./sessionService";
import { z } from "zod";

const MOCK_READ_NOTIF_KEY = "kofu.mock.notifications.read.v1";
const MOCK_CUSTOM_NOTIF_KEY = "kofu.mock.notifications.custom.v1";
const NOTIF_EVENT_NAME = "kofu:notifications-change";

const CustomNotificationRecordSchema = NotificationItemSchema.extend({
  role: z.enum(["MEMBER", "MEMBER_VIP", "ADMIN"]).optional(),
  user_id: z.string().optional(),
});
type CustomNotificationRecord = z.infer<typeof CustomNotificationRecordSchema>;

function readStoredReadIds(): Set<string> {
  if (typeof window === "undefined") {
    return new Set();
  }
  try {
    const raw = window.localStorage.getItem(MOCK_READ_NOTIF_KEY);
    if (!raw) return new Set();
    const parsed = z.array(z.string()).safeParse(JSON.parse(raw));
    return parsed.success ? new Set(parsed.data) : new Set();
  } catch {
    return new Set();
  }
}

function writeStoredReadIds(ids: Set<string>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      MOCK_READ_NOTIF_KEY,
      JSON.stringify(Array.from(ids)),
    );
  } catch {
    // Ignore storage issues
  }
  window.dispatchEvent(new CustomEvent(NOTIF_EVENT_NAME));
}

function readCustomNotifications(): CustomNotificationRecord[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(MOCK_CUSTOM_NOTIF_KEY);
    if (!raw) return [];
    const parsed = z
      .array(CustomNotificationRecordSchema)
      .safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function addMockNotification(input: {
  role?: "MEMBER" | "MEMBER_VIP" | "ADMIN";
  user_id?: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
}): void {
  if (typeof window === "undefined" || !isMockModeEnabled()) {
    return;
  }
  const existing = readCustomNotifications();
  const created: CustomNotificationRecord = {
    id: `ntf-dyn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    type: input.type,
    title: input.title,
    body: input.body,
    href: input.href,
    is_read: false,
    created_at: new Date().toISOString(),
    role: input.role,
    user_id: input.user_id,
  };
  try {
    window.localStorage.setItem(
      MOCK_CUSTOM_NOTIF_KEY,
      JSON.stringify([created, ...existing].slice(0, 50)),
    );
  } catch {
    // Ignore storage issues
  }
  window.dispatchEvent(new CustomEvent(NOTIF_EVENT_NAME));
}

export function subscribeNotificationsChange(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === MOCK_READ_NOTIF_KEY ||
      event.key === MOCK_CUSTOM_NOTIF_KEY
    ) {
      callback();
    }
  };
  window.addEventListener(NOTIF_EVENT_NAME, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(NOTIF_EVENT_NAME, callback);
    window.removeEventListener("storage", onStorage);
  };
}

function hydrateMockList(role: UserRole): NotificationList {
  if (role === "GUEST") {
    return { items: [], unread_count: 0 };
  }
  const readIds = readStoredReadIds();
  const activeUserId = getStoredMockSession().user?.id;
  const customItems: NotificationItem[] = readCustomNotifications()
    .filter((item) => {
      if (item.user_id && activeUserId) {
        return item.user_id === activeUserId;
      }
      return !item.role || item.role === role;
    })
    .map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body,
      href: item.href,
      is_read: item.is_read || readIds.has(item.id),
      created_at: item.created_at,
    }));

  const seededItems: NotificationItem[] = buildMockNotifications(role).map(
    (item) => ({
      ...item,
      is_read: item.is_read || readIds.has(item.id),
    }),
  );

  const items = [...customItems, ...seededItems].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  const unreadCount = items.filter((item) => !item.is_read).length;
  return NotificationListSchema.parse({ items, unread_count: unreadCount });
}

export const notificationService = {
  async getNotifications(role: UserRole): Promise<NotificationList> {
    if (isMockModeEnabled()) {
      return hydrateMockList(role);
    }
    const response = await httpClient.get<unknown>("/notifications");
    return NotificationListSchema.parse(mapLiveNotifications(response.data));
  },

  async markAsRead(id: string, role: UserRole): Promise<NotificationList> {
    if (isMockModeEnabled()) {
      const readIds = readStoredReadIds();
      readIds.add(id);
      writeStoredReadIds(readIds);
      return hydrateMockList(role);
    }
    await httpClient.patch<unknown>(
      `/notifications/${encodeURIComponent(id)}/read`,
    );
    const response = await httpClient.get<unknown>("/notifications");
    return NotificationListSchema.parse(mapLiveNotifications(response.data));
  },

  async markAllAsRead(role: UserRole): Promise<NotificationList> {
    if (isMockModeEnabled()) {
      const current = hydrateMockList(role).items;
      const readIds = readStoredReadIds();
      for (const item of current) {
        readIds.add(item.id);
      }
      writeStoredReadIds(readIds);
      return hydrateMockList(role);
    }
    await httpClient.post<unknown>("/notifications/read-all");
    const response = await httpClient.get<unknown>("/notifications");
    return NotificationListSchema.parse(mapLiveNotifications(response.data));
  },
};
