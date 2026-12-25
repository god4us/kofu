/**
 * Memvalidasi URL gambar agar aplikasi tidak pernah merender <img src="">
 * atau skema URL yang tidak aman. Mengembalikan null jika URL kosong/spasi
 * atau tidak diawali `/`, `http://`, `https://`, `data:`, atau `blob:`.
 */
export function resolveSafeImageSrc(url?: string | null): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (trimmed.length === 0) return null;
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  return null;
}
