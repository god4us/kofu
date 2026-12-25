import { type BadgeVariant } from "@/components/ui/Badge";
import { type OrderStatus, type PaymentMethod } from "@/services/schemas";

export interface OrderStatusMeta {
  label: string;
  shortLabel: string;
  variant: BadgeVariant;
  description: string;
  stepIndex: number; // 0-3 for timeline, -1 for failed
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  PENDING_PAYMENT: {
    label: "Menunggu Pembayaran",
    shortLabel: "Belum Bayar",
    variant: "warning",
    description:
      "Selesaikan pembayaran sebelum batas waktu agar pesanan segera diproses.",
    stepIndex: 0,
  },
  PAID: {
    label: "Pembayaran Diterima",
    shortLabel: "Dibayar",
    variant: "success",
    description: "Pembayaran telah diverifikasi dan menunggu penyiapan paket.",
    stepIndex: 1,
  },
  PROCESSED: {
    label: "Sedang Dikemas",
    shortLabel: "Dikemas",
    variant: "rose",
    description: "Tim Kofu sedang menyiapkan dan mengemas pesanan Anda.",
    stepIndex: 1,
  },
  SHIPPED: {
    label: "Sedang Dikirim",
    shortLabel: "Dikirim",
    variant: "neutral",
    description: "Paket telah diserahkan ke kurir menuju alamat tujuan.",
    stepIndex: 2,
  },
  COMPLETED: {
    label: "Selesai",
    shortLabel: "Selesai",
    variant: "success",
    description: "Pesanan selesai dan EXP belanja telah ditambahkan ke akun.",
    stepIndex: 3,
  },
  CANCELLED: {
    label: "Dibatalkan",
    shortLabel: "Dibatalkan",
    variant: "danger",
    description: "Pesanan dibatalkan dan stok produk telah dikembalikan.",
    stepIndex: -1,
  },
  EXPIRED: {
    label: "Kedaluwarsa",
    shortLabel: "Kedaluwarsa",
    variant: "danger",
    description:
      "Batas waktu pembayaran telah berakhir dan stok dikembalikan.",
    stepIndex: -1,
  },
};

export interface PaymentMethodOption {
  value: PaymentMethod;
  label: string;
  subtitle: string;
  tag?: string;
}

export const PAYMENT_METHOD_OPTIONS: PaymentMethodOption[] = [
  {
    value: "qris",
    label: "QRIS",
    subtitle: "Scan dari m-banking, GoPay, OVO, DANA, ShopeePay",
    tag: "Instan",
  },
  {
    value: "bca_va",
    label: "BCA Virtual Account",
    subtitle: "Transfer otomatis via m-BCA, KlikBCA, atau ATM BCA",
  },
  {
    value: "bni_va",
    label: "BNI Virtual Account",
    subtitle: "Transfer otomatis via BNI Mobile Banking atau ATM BNI",
  },
  {
    value: "bri_va",
    label: "BRI Virtual Account",
    subtitle: "Transfer otomatis via BRImo atau ATM BRI",
  },
  {
    value: "mandiri_bill",
    label: "Mandiri Bill",
    subtitle: "Bayar melalui menu Multipayment di Livin' by Mandiri",
  },
];

export const COURIER_TRACKING_URL_MAP: Record<string, string> = {
  jne: "https://www.jne.co.id/tracking-package",
  jnt: "https://jet.co.id/track",
  sicepat: "https://www.sicepat.com/checkAwb",
};

export function getCourierTrackingUrl(courierCode: string): string {
  const key = courierCode.toLowerCase();
  return (
    COURIER_TRACKING_URL_MAP[key] ??
    "https://www.jne.co.id/tracking-package"
  );
}

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatOrderDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "-";
  return dateFormatter.format(new Date(ms));
}

export function formatOrderDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "-";
  return `${dateTimeFormatter.format(new Date(ms))} WIB`;
}

export function formatWeightLabel(grams: number): string {
  if (grams >= 1000) {
    return `${(grams / 1000).toFixed(2).replace(".", ",")} kg`;
  }
  return `${grams} g`;
}

export function generateUuidV4(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function getPaymentInstructionsByMethod(method: PaymentMethod): string[] {
  switch (method) {
    case "qris":
      return [
        "Buka aplikasi m-banking atau e-wallet pilihan Anda (GoPay, OVO, DANA, ShopeePay).",
        "Pilih menu Scan / Bayar QRIS, lalu arahkan kamera ke kode QR di atas.",
        "Pastikan nama penerima adalah KOFU KIDS dan nominal sesuai total tagihan.",
        "Konfirmasi pembayaran, lalu tekan Cek Status Pembayaran bila status belum berubah.",
      ];
    case "bca_va":
      return [
        "Buka m-BCA / KlikBCA / ATM BCA lalu pilih menu Transfer ke BCA Virtual Account.",
        "Masukkan nomor Virtual Account yang tertera di atas.",
        "Periksa nama pelanggan dan total tagihan, lalu selesaikan pembayaran.",
      ];
    case "bni_va":
      return [
        "Buka BNI Mobile Banking atau ATM BNI lalu pilih menu Virtual Account Billing.",
        "Masukkan nomor Virtual Account yang tertera di atas.",
        "Pastikan detail tagihan sesuai, lalu konfirmasi transaksi.",
      ];
    case "bri_va":
      return [
        "Buka aplikasi BRImo atau ATM BRI lalu pilih menu BRIVA.",
        "Masukkan nomor Virtual Account yang tertera di atas.",
        "Periksa rincian pembayaran lalu selesaikan transaksi dengan PIN Anda.",
      ];
    case "mandiri_bill":
      return [
        "Buka aplikasi Livin' by Mandiri lalu pilih menu Bayar > Multipayment.",
        "Masukkan kode perusahaan (70012) dan nomor tagihan yang tertera di atas.",
        "Pastikan nominal pembayaran sudah tepat, lalu konfirmasi transaksi.",
      ];
  }
}
