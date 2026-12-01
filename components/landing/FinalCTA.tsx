"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n";
import { DemoButton } from "@/components/DemoButton";

export function FinalCTA() {
  const { t } = useTranslation();
  const router = useRouter();
  const [email, setEmail] = useState("");

  // The beta is open for sign-up: continue to account creation with the
  // email pre-filled. (This form used to store the address only in the
  // visitor's own localStorage, so requests never reached anyone.)
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/signup?email=${encodeURIComponent(email.trim())}`);
  };

  return (
    <section id="cta" className="py-28 md:py-32 text-center">
      <div className="container-x">
        <h2 className="display-serif text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-normal leading-[1] mb-6">
          {t("cta.title_part1")}
          <br />
          <em className="italic text-terra">{t("cta.title_em")}</em>
        </h2>

        <p className="text-lg md:text-xl text-muted max-w-[540px] mx-auto mb-10">{t("cta.subtitle")}</p>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row gap-3 max-w-[480px] mx-auto"
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("hero.form_placeholder")}
            className="flex-1 px-6 py-[18px] bg-paper border border-line rounded-full text-[15px] focus:outline-none focus:border-forest transition-colors"
          />
          <button type="submit" className="btn-primary justify-center">
            <span>{t("hero.form_cta")}</span>
            <span>→</span>
          </button>
        </form>

        <div className="mt-8 flex flex-col items-center gap-3">
          <p className="text-sm text-muted">{t("cta.demo_hint")}</p>
          <DemoButton className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-ink/25 text-ink font-semibold text-sm transition-all hover:border-forest hover:text-forest" />
        </div>
      </div>
    </section>
  );
}
