"use client";

import { useMemo } from "react";
import { QrCode } from "lucide-react";

/**
 * Deterministic visual QR-style graphic generated purely as inline SVG
 * from the payment payload string so no external QR service is required.
 */
function buildQrMatrix(payload: string, size = 21): boolean[][] {
  let seed = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    seed ^= payload.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextBit = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % 10 < 5;
  };

  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const row = matrix[r0 + r];
        if (row) row[c0 + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      const row = matrix[r];
      if (row) {
        if (r === 6 || c === 6) {
          row[c] = (r + c) % 2 === 0;
        } else {
          row[c] = nextBit();
        }
      }
    }
  }
  return matrix;
}

export interface QrisCodeCardProps {
  payload: string;
  orderNumber: string;
}

export function QrisCodeCard({ payload, orderNumber }: QrisCodeCardProps) {
  const matrix = useMemo(() => buildQrMatrix(payload, 21), [payload]);
  const cellSize = 10;
  const padding = 16;
  const totalSize = 21 * cellSize + padding * 2;

  return (
    <div className="mx-auto w-full max-w-[280px] rounded-[16px] border border-[#ECE8E6] bg-white p-4 shadow-[0_4px_14px_rgba(23,21,22,0.05)] space-y-3 text-center">
      <div className="flex items-center justify-center gap-2 text-[#171516]">
        <QrCode className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
        <span className="text-[13px] font-bold tracking-[0.06em] uppercase">
          QRIS KOFU
        </span>
      </div>

      <div className="rounded-[12px] bg-white p-2 border border-[#ECE8E6] flex items-center justify-center">
        <svg
          width={totalSize}
          height={totalSize}
          viewBox={`0 0 ${totalSize} ${totalSize}`}
          role="img"
          aria-label={`Kode QRIS untuk pesanan ${orderNumber}`}
          className="w-full h-auto max-w-[224px]"
        >
          <rect width={totalSize} height={totalSize} fill="#FFFFFF" rx="8" />
          {matrix.map((row, rIdx) =>
            row.map((filled, cIdx) =>
              filled ? (
                <rect
                  key={`${rIdx}-${cIdx}`}
                  x={padding + cIdx * cellSize}
                  y={padding + rIdx * cellSize}
                  width={cellSize - 1}
                  height={cellSize - 1}
                  rx="2"
                  fill="#171516"
                />
              ) : null,
            ),
          )}
        </svg>
      </div>

      <p className="text-[12px] font-medium text-[#5E585A]">
        NMID: <span className="tabular-nums">ID1026000048921</span> · KOFU KIDS
      </p>
    </div>
  );
}
