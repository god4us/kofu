"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { type UserRole } from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { type MockHomeScenario } from "@/services/storefrontService";
import { useAppShell } from "./AppShellProvider";

const ROLES: Array<{ value: UserRole; label: string }> = [
  { value: "GUEST", label: "GUEST" },
  { value: "MEMBER", label: "MEMBER" },
  { value: "MEMBER_VIP", label: "MEMBER VIP" },
  { value: "ADMIN", label: "ADMIN" },
];

const SCENARIOS: Array<{ value: MockHomeScenario; label: string }> = [
  { value: "normal", label: "Normal" },
  { value: "empty", label: "Kosong" },
  { value: "error", label: "Error" },
];

export function MockRoleSwitcher() {
  const pathname = usePathname();
  const isAuthRoute = pathname.startsWith("/auth");
  const isAdminRoute = pathname.startsWith("/admin");
  const { role, switchRole, mockScenario, setMockScenario, hydrated } =
    useAppShell();
  const [expanded, setExpanded] = useState(false);

  if (!hydrated || !isMockModeEnabled()) {
    return null;
  }

  return (
    <div
      className={[
        "fixed left-4 z-40",
        isAuthRoute || isAdminRoute ? "bottom-4" : "bottom-[96px] md:bottom-5",
      ].join(" ")}
    >
      {expanded ? (
        <div className="w-[260px] rounded-[16px] bg-white border border-[#ECE8E6] shadow-[0_12px_32px_rgba(23,21,22,0.14)] p-3.5 space-y-3 animate-kofu-fade">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[#171516]">
              Simulasi Peran (Mock)
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Tutup panel simulasi"
              className="inline-flex h-[44px] w-[44px] -my-2 -mr-2 items-center justify-center rounded-full text-[#5E585A] hover:bg-[#F7F5F3] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {ROLES.map((item) => {
              const active = role === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => switchRole(item.value)}
                  className={[
                    "min-h-[44px] px-2.5 rounded-[10px] text-[12px] font-semibold border transition-colors cursor-pointer",
                    active
                      ? "bg-[#9E475C] text-white border-[#9E475C]"
                      : "bg-[#F7F5F3] text-[#171516] border-[#ECE8E6] hover:bg-[#F5EAEB]",
                  ].join(" ")}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="pt-2 border-t border-[#ECE8E6] space-y-1.5">
            <span className="block text-[12px] font-medium text-[#5E585A]">
              Kondisi Beranda
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {SCENARIOS.map((item) => {
                const active = mockScenario === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setMockScenario(item.value)}
                    className={[
                      "min-h-[44px] px-2 rounded-[10px] text-[12px] font-semibold border transition-colors cursor-pointer",
                      active
                        ? "bg-[#171516] text-white border-[#171516]"
                        : "bg-white text-[#5E585A] border-[#ECE8E6] hover:bg-[#F7F5F3]",
                    ].join(" ")}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full bg-[#171516]/90 text-white text-[12px] font-semibold shadow-[0_8px_20px_rgba(23,21,22,0.18)] backdrop-blur-md hover:bg-[#171516] transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{role === "MEMBER_VIP" ? "VIP" : role}</span>
        </button>
      )}
    </div>
  );
}
