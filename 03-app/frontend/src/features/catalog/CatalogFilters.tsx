"use client";

import { Check } from "lucide-react";
import { type Category, type ReleasePhase } from "@/services/schemas";

export const CHILD_SIZE_OPTIONS = [
  "2T",
  "4T",
  "6T",
  "8T",
  "10T",
  "12T",
  "14T",
] as const;

export const RELEASE_PHASE_OPTIONS: Array<{
  value: ReleasePhase | "";
  label: string;
}> = [
  { value: "", label: "Semua Koleksi" },
  { value: "OPEN", label: "Rilis Terbuka" },
  { value: "VIP_EARLY_ACCESS", label: "Akses Awal VIP" },
  { value: "COMING_SOON", label: "Segera Hadir" },
];

export interface CatalogFilterValues {
  category: string;
  size: string;
  release_phase: ReleasePhase | "";
  in_stock_only: boolean;
  tag: "clearance" | "new_drop" | "bestseller" | "";
}

export interface CatalogFiltersProps {
  categories: Category[];
  values: CatalogFilterValues;
  onChange: (next: Partial<CatalogFilterValues>) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function CatalogFilters({
  categories,
  values,
  onChange,
  onReset,
  hasActiveFilters,
}: CatalogFiltersProps) {
  return (
    <div className="space-y-6">
      {/* Category */}
      <div className="space-y-2.5">
        <h3 className="text-[14px] font-semibold text-[#171516]">Kategori</h3>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onChange({ category: "" })}
            className={[
              "w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14px] transition-colors cursor-pointer",
              values.category === ""
                ? "bg-[#F9EFF1] text-[#84384B] font-semibold"
                : "text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516]",
            ].join(" ")}
          >
            <span>Semua Kategori</span>
            {values.category === "" ? (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : null}
          </button>
          {categories.map((cat) => {
            const active = values.category === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onChange({ category: active ? "" : cat.slug })}
                className={[
                  "w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14px] transition-colors cursor-pointer",
                  active
                    ? "bg-[#F9EFF1] text-[#84384B] font-semibold"
                    : "text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516]",
                ].join(" ")}
              >
                <span>{cat.name}</span>
                {active ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Child sizes */}
      <div className="space-y-2.5 pt-4 border-t border-[#ECE8E6]">
        <h3 className="text-[14px] font-semibold text-[#171516]">
          Ukuran Anak
        </h3>
        <div className="flex flex-wrap gap-2">
          {CHILD_SIZE_OPTIONS.map((size) => {
            const active = values.size === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() => onChange({ size: active ? "" : size })}
                className={[
                  "min-h-[44px] min-w-[52px] px-3 rounded-[10px] border text-[13px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-[#9E475C] bg-[#9E475C] text-white"
                    : "border-[#ECE8E6] bg-white text-[#171516] hover:border-[#8F888B]",
                ].join(" ")}
              >
                {size}
              </button>
            );
          })}
        </div>
      </div>

      {/* Release phase */}
      <div className="space-y-2.5 pt-4 border-t border-[#ECE8E6]">
        <h3 className="text-[14px] font-semibold text-[#171516]">Fase Rilis</h3>
        <div className="space-y-1">
          {RELEASE_PHASE_OPTIONS.map((phase) => {
            const active = values.release_phase === phase.value;
            return (
              <button
                key={phase.value || "all"}
                type="button"
                onClick={() => onChange({ release_phase: phase.value })}
                className={[
                  "w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14px] transition-colors cursor-pointer",
                  active
                    ? "bg-[#F9EFF1] text-[#84384B] font-semibold"
                    : "text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516]",
                ].join(" ")}
              >
                <span>{phase.label}</span>
                {active ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* In-stock toggle */}
      <div className="pt-4 border-t border-[#ECE8E6]">
        <button
          type="button"
          role="switch"
          aria-checked={values.in_stock_only}
          onClick={() => onChange({ in_stock_only: !values.in_stock_only })}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 cursor-pointer"
        >
          <span className="text-[14px] font-semibold text-[#171516]">
            Hanya Stok Tersedia
          </span>
          <span
            className={[
              "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-150",
              values.in_stock_only ? "bg-[#9E475C]" : "bg-[#D7D0CE]",
            ].join(" ")}
          >
            <span
              className={[
                "inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-150",
                values.in_stock_only ? "translate-x-6" : "translate-x-1",
              ].join(" ")}
            />
          </span>
        </button>
      </div>

      {hasActiveFilters ? (
        <div className="pt-2">
          <button
            type="button"
            onClick={onReset}
            className="w-full min-h-[44px] rounded-[12px] border border-[#ECE8E6] bg-[#F7F5F3] text-[14px] font-semibold text-[#171516] hover:bg-[#ECE8E6] transition-colors cursor-pointer"
          >
            Reset Filter
          </button>
        </div>
      ) : null}
    </div>
  );
}
