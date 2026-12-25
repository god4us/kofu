export interface FieldError {
  field?: string | null;
  code: string;
  message: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: FieldError[] | null;
  requestId?: string;
}

export class HttpClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly errors: FieldError[] | null;

  constructor(params: {
    message: string;
    status: number;
    code?: string;
    requestId?: string;
    errors?: FieldError[] | null;
  }) {
    super(params.message);
    this.name = "HttpClientError";
    this.status = params.status;
    this.code = params.code ?? "HTTP_ERROR";
    this.requestId = params.requestId;
    this.errors = params.errors ?? null;
  }
}

export function formatShortRequestId(requestId?: string): string {
  if (!requestId) return "";
  return requestId.trim().slice(0, 8).toUpperCase();
}

export function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ??
    "http://localhost:8080/api/v1"
  );
}

// In-memory JWT access token (never stored in localStorage to minimize XSS risk)
const SESSION_MARKER_KEY = "kofu_has_session";
let inMemoryAccessToken: string | null = null;
let pendingRefreshPromise: Promise<string | null> | null = null;

export function markSessionActive(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_MARKER_KEY, "1");
  } catch {
    // Ignore storage issues in private mode
  }
}

export function clearSessionMarker(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_MARKER_KEY);
  } catch {
    // Ignore storage issues in private mode
  }
}

export function hasSessionMarker(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SESSION_MARKER_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token && token.trim().length > 0 ? token.trim() : null;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function clearAccessToken(): void {
  inMemoryAccessToken = null;
}

function shouldSkipRefresh(path: string): boolean {
  return (
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/refresh") ||
    path.startsWith("/auth/verify-wa-otp") ||
    path.startsWith("/auth/reset-password") ||
    path.startsWith("/auth/forgot-password")
  );
}

export async function tryRefreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") {
    return null;
  }
  if (pendingRefreshPromise) {
    return pendingRefreshPromise;
  }
  pendingRefreshPromise = (async () => {
    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "include",
      });
      if (!response.ok) {
        clearAccessToken();
        if (response.status === 401) {
          clearSessionMarker();
        }
        return null;
      }
      const parsed = (await response.json()) as {
        data?: { access_token?: string } | null;
      };
      const nextToken = parsed.data?.access_token ?? null;
      setAccessToken(nextToken);
      if (nextToken) {
        markSessionActive();
      }
      return nextToken;
    } catch {
      return null;
    } finally {
      pendingRefreshPromise = null;
    }
  })();
  return pendingRefreshPromise;
}

export interface HttpRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;
  accessToken?: string | null;
  skipAuthRefresh?: boolean;
}

function isEnvelopeRecord(value: unknown): value is ApiEnvelope<unknown> {
  if (typeof value !== "object" || value === null) return false;
  return "success" in value && "message" in value && "data" in value;
}

async function performRequest<T>(
  path: string,
  options: HttpRequestOptions = {},
  hasRetried = false,
): Promise<ApiEnvelope<T>> {
  const {
    body,
    timeoutMs = 12_000,
    accessToken,
    skipAuthRefresh = false,
    headers,
    ...rest
  } = options;

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("Accept")) {
    requestHeaders.set("Accept", "application/json");
  }
  if (body !== undefined && !isFormData && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  const tokenToUse = accessToken ?? inMemoryAccessToken;
  if (tokenToUse && !requestHeaders.has("Authorization")) {
    requestHeaders.set("Authorization", `Bearer ${tokenToUse}`);
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  try {
    const response = await fetch(url, {
      ...rest,
      headers: requestHeaders,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
      credentials: rest.credentials ?? "include",
      signal: controller.signal,
    });

    if (
      response.status === 401 &&
      !hasRetried &&
      !skipAuthRefresh &&
      !shouldSkipRefresh(normalizedPath)
    ) {
      const refreshed = await tryRefreshAccessToken();
      if (refreshed) {
        clearTimeout(timer);
        return performRequest<T>(
          path,
          { ...options, accessToken: refreshed },
          true,
        );
      }
    }

    const requestId = response.headers.get("X-Request-ID") ?? undefined;
    const contentType = response.headers.get("Content-Type") ?? "";

    let parsed: unknown = null;
    if (contentType.includes("application/json")) {
      parsed = (await response.json()) as unknown;
    }

    if (!response.ok) {
      const envelope = isEnvelopeRecord(parsed) ? parsed : null;
      const firstError = envelope?.errors?.[0];
      const baseMessage =
        envelope?.message ??
        (response.status >= 500
          ? "Layanan sedang mengalami kendala. Silakan coba beberapa saat lagi."
          : "Permintaan tidak dapat diproses.");

      const shortRef = formatShortRequestId(requestId);
      const message =
        response.status >= 500 && shortRef
          ? `${baseMessage} (Kode Ref: ${shortRef})`
          : baseMessage;

      throw new HttpClientError({
        message,
        status: response.status,
        code: firstError?.code ?? `HTTP_${response.status}`,
        requestId,
        errors: envelope?.errors ?? null,
      });
    }

    if (isEnvelopeRecord(parsed)) {
      return {
        success: parsed.success,
        message: parsed.message,
        data: parsed.data as T | null,
        errors: parsed.errors ?? null,
        requestId,
      };
    }

    return {
      success: true,
      message: "Berhasil",
      data: parsed as T | null,
      errors: null,
      requestId,
    };
  } catch (err: unknown) {
    if (err instanceof HttpClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new HttpClientError({
        message: "Koneksi melebihi batas waktu. Periksa jaringan lalu coba lagi.",
        status: 504,
        code: "REQUEST_TIMEOUT",
      });
    }
    throw new HttpClientError({
      message: "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.",
      status: 0,
      code: "NETWORK_ERROR",
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function httpRequest<T>(
  path: string,
  options: HttpRequestOptions = {},
): Promise<ApiEnvelope<T>> {
  return performRequest<T>(path, options, false);
}

async function getBlob(
  path: string,
  options: HttpRequestOptions = {},
  hasRetried = false,
): Promise<{ blob: Blob; filename: string }> {
  const {
    timeoutMs = 15_000,
    accessToken,
    headers,
    body: _unusedBody,
    skipAuthRefresh: _unusedSkip,
    ...rest
  } = options;
  void _unusedBody;
  void _unusedSkip;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const requestHeaders = new Headers(headers);
  const tokenToUse = accessToken ?? inMemoryAccessToken;
  if (tokenToUse && !requestHeaders.has("Authorization")) {
    requestHeaders.set("Authorization", `Bearer ${tokenToUse}`);
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  try {
    const response = await fetch(url, {
      ...rest,
      method: "GET",
      headers: requestHeaders,
      credentials: "include",
      signal: controller.signal,
    });
    if (response.status === 401 && !hasRetried) {
      const refreshed = await tryRefreshAccessToken();
      if (refreshed) {
        clearTimeout(timer);
        return getBlob(path, { ...options, accessToken: refreshed }, true);
      }
    }
    if (!response.ok) {
      throw new HttpClientError({
        message: "Gagal mengunduh berkas dari server.",
        status: response.status,
        code: `HTTP_${response.status}`,
      });
    }
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] ?? "kofu-export.csv";
    const blob = await response.blob();
    return { blob, filename };
  } finally {
    clearTimeout(timer);
  }
}

export const httpClient = {
  get: <T>(path: string, options?: HttpRequestOptions) =>
    httpRequest<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: HttpRequestOptions) =>
    httpRequest<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown, options?: HttpRequestOptions) =>
    httpRequest<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: HttpRequestOptions) =>
    httpRequest<T>(path, { ...options, method: "DELETE" }),
  getBlob: (path: string, options?: HttpRequestOptions) =>
    getBlob(path, options, false),
};
