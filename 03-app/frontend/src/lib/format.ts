const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${rupiahFormatter.format(safe)}`;
}

/**
 * Menyamarkan sebagian digit harga VIP untuk teaser GUEST/MEMBER
 * (contoh: 85000 -> "Rp •5.000", 129000 -> "Rp 1•9.000").
 */
export function formatMaskedVipPrice(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const formatted = rupiahFormatter.format(safe);
  const digitPositions: number[] = [];
  for (let i = 0; i < formatted.length; i += 1) {
    const ch = formatted[i];
    if (ch && ch >= "0" && ch <= "9") {
      digitPositions.push(i);
    }
  }
  if (digitPositions.length === 0) {
    return "Rp •••";
  }
  const maskPosIndex = digitPositions.length >= 6 ? 1 : 0;
  const targetIdx = digitPositions[maskPosIndex] ?? 0;
  return `Rp ${formatted.slice(0, targetIdx)}•${formatted.slice(targetIdx + 1)}`;
}

/**
 * Menormalisasi nomor WhatsApp Indonesia ke format internasional `628xxxxxxxxx`.
 */
export function normalizeWaNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) {
    return digits;
  }
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith("8")) {
    return `62${digits}`;
  }
  return digits;
}

export function buildWaLink(rawNumber: string, prefillText?: string): string {
  const normalized = normalizeWaNumber(rawNumber);
  if (!prefillText) {
    return `https://wa.me/${normalized}`;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(prefillText)}`;
}

export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
}

/**
 * Menghitung selisih waktu server menggunakan offset (serverTimeMs - clientTimeMs)
 * sehingga countdown tetap akurat walau jam perangkat pengguna meleset.
 */
export function computeServerTimeOffsetMs(serverIsoTime: string): number {
  const serverMs = Date.parse(serverIsoTime);
  if (Number.isNaN(serverMs)) return 0;
  return serverMs - Date.now();
}

export function getCountdownParts(
  targetIsoTime: string,
  serverOffsetMs = 0,
): CountdownParts {
  const targetMs = Date.parse(targetIsoTime);
  if (Number.isNaN(targetMs)) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isExpired: true,
    };
  }

  const syncedNowMs = Date.now() + serverOffsetMs;
  const totalMs = Math.max(0, targetMs - syncedNowMs);

  const totalSeconds = Math.floor(totalMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    isExpired: totalMs === 0,
  };
}

export function formatCountdownLabel(parts: CountdownParts): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  if (parts.days > 0) {
    return `${parts.days}h ${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`;
  }
  return `${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`;
}
