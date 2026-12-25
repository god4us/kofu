"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFFFFF",
          color: "#171516",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: "420px",
            width: "100%",
            textAlign: "center",
            padding: "32px",
            borderRadius: "16px",
            backgroundColor: "#F7F5F3",
            border: "1px solid #ECE8E6",
          }}
        >
          <h1 style={{ fontSize: "22px", fontWeight: 700, marginBottom: "8px" }}>
            Halaman mengalami gangguan
          </h1>
          <p
            style={{
              fontSize: "14px",
              color: "#5E585A",
              lineHeight: 1.5,
              marginBottom: "24px",
            }}
          >
            Maaf atas ketidaknyamanannya. Tekan tombol di bawah untuk memuat
            ulang aplikasi Kofu.
            {error.digest ? (
              <span
                style={{
                  display: "block",
                  marginTop: "8px",
                  fontSize: "12px",
                  color: "#6E686A",
                }}
              >
                Kode Ref: {error.digest.slice(0, 8).toUpperCase()}
              </span>
            ) : null}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              width: "100%",
              minHeight: "48px",
              borderRadius: "12px",
              border: "none",
              backgroundColor: "#9E475C",
              color: "#FFFFFF",
              fontSize: "15px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Pulihkan Aplikasi
          </button>
        </div>
      </body>
    </html>
  );
}
