"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, HelpCircle, MessageCircle } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { buildWaLink } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { type FaqItem } from "@/services/schemas";
import { storefrontService } from "@/services/storefrontService";

export function FaqView() {
  const { settings, mockScenario } = useAppShell();
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("Semua");
  const [openId, setOpenId] = useState<string | null>(null);

  const loadFaqs = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      if (mockScenario === "error") {
        throw new HttpClientError({
          message:
            "Gagal memuat daftar pertanyaan saat ini. Silakan coba muat ulang. (Kode Ref: KFU55D1E)",
          status: 500,
          code: "MOCK_FAQ_ERROR",
          requestId: "kfu55d1e-mock-500",
        });
      }
      const list = await storefrontService.getFaqs();
      setFaqs(list);
      if (list[0]) {
        setOpenId(list[0].id);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat pusat bantuan. Silakan muat ulang.",
      );
      setFaqs([]);
    } finally {
      setLoading(false);
    }
  }, [mockScenario]);

  useEffect(() => {
    void loadFaqs();
  }, [loadFaqs]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(faqs.map((item) => item.category)));
    return ["Semua", ...unique];
  }, [faqs]);

  const filteredFaqs = useMemo(() => {
    if (activeCategory === "Semua") return faqs;
    return faqs.filter((item) => item.category === activeCategory);
  }, [activeCategory, faqs]);

  const waHref = buildWaLink(
    settings.cs_wa_number,
    "Halo Admin Kofu, saya butuh bantuan mengenai pertanyaan saya.",
  );

  return (
    <div className="mx-auto max-w-[920px] px-4 md:px-8 pt-6 pb-16 md:pt-10 md:pb-20 space-y-8">
      <div className="space-y-2 pb-5 border-b border-[#ECE8E6]">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#84384B]">
          Pusat Bantuan
        </p>
        <h1 className="text-[24px] md:text-[32px] font-bold text-[#171516] tracking-[-0.015em]">
          Pertanyaan yang Sering Diajukan
        </h1>
        <p className="text-[14px] md:text-[15px] text-[#5E585A] leading-relaxed">
          Panduan singkat mengenai cara belanja, program Member VIP, jadwal
          rilis baru, dan pengiriman di Kofu.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-16 w-full rounded-[14px]" />
          ))}
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Gagal memuat FAQ"
          description={errorMessage}
          onRetry={() => void loadFaqs()}
        />
      ) : faqs.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada daftar pertanyaan"
          description="Tim kami sedang memperbarui panduan. Sementara itu, silakan chat Admin langsung melalui WhatsApp."
        />
      ) : (
        <>
          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => {
              const active = category === activeCategory;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setActiveCategory(category)}
                  className={[
                    "min-h-[44px] px-4 rounded-full border text-[13px] font-semibold transition-colors cursor-pointer",
                    active
                      ? "bg-[#9E475C] border-[#9E475C] text-white"
                      : "bg-[#F7F5F3] border-[#ECE8E6] text-[#171516] hover:bg-[#F5EAEB] hover:border-[#EAD8DC] hover:text-[#84384B]",
                  ].join(" ")}
                >
                  {category}
                </button>
              );
            })}
          </div>

          {/* Accordion List */}
          <div className="divide-y divide-[#ECE8E6] rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
            {filteredFaqs.map((item) => {
              const isOpen = openId === item.id;
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${item.id}`}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="w-full min-h-[56px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F5F3]/70 transition-colors cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <span className="inline-block text-[12px] font-semibold text-[#84384B]">
                        {item.category}
                      </span>
                      <p className="text-[15px] font-semibold text-[#171516] leading-snug">
                        {item.question}
                      </p>
                    </div>
                    <ChevronDown
                      className={[
                        "h-5 w-5 shrink-0 text-[#5E585A] transition-transform duration-200",
                        isOpen ? "rotate-180 text-[#9E475C]" : "",
                      ].join(" ")}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen ? (
                    <div
                      id={`faq-panel-${item.id}`}
                      role="region"
                      className="px-5 pb-5 pt-0 text-[14px] text-[#5E585A] leading-relaxed"
                    >
                      {item.answer}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Soft Sage WhatsApp Admin Support Card */}
      <div className="rounded-[16px] bg-[#EEF5F0] border border-[#DCEAE1] p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[16px] md:text-[18px] font-bold text-[#1F5E3E]">
            Masih Bingung? Chat WhatsApp Admin
          </h2>
          <p className="text-[14px] text-[#1F5E3E]/85 leading-relaxed">
            Tim kami siap membantu pilihan ukuran, status rilis, maupun
            informasi pesanan Anda.
          </p>
        </div>
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center gap-2 min-h-[48px] px-5 rounded-[12px] bg-[#1F5E3E] text-white text-[14px] font-semibold hover:bg-[#184B31] transition-colors"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>Chat Admin WA</span>
        </a>
      </div>
    </div>
  );
}
