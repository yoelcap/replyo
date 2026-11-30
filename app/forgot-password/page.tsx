"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase-client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { TranslationProvider, useTranslation } from "@/lib/i18n";
import { useCaptcha, isCaptchaError } from "@/components/auth/Turnstile";

function ForgotPasswordForm() {
  const { t } = useTranslation();
  const captcha = useCaptcha();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      captchaToken: captcha.token,
    });
    captcha.reset(); // tokens are single-use

    if (resetError) {
      setError(
        isCaptchaError(resetError.message) ? t("auth.errors.captchaFailed") : t("auth.errors.unknown")
      );
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  if (success) {
    return (
      <AuthLayout
        title={t("auth.forgotPassword.checkEmailTitle")}
        subtitle={t("auth.forgotPassword.sentTo").replace("{email}", email)}
      >
        <Link
          href="/login"
          className="block text-center text-sm text-forest font-medium hover:text-terra transition-colors"
        >
          {t("auth.forgotPassword.backToLogin")}
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("auth.forgotPassword.title")}
      subtitle={t("auth.forgotPassword.subtitle")}
      footer={
        <Link href="/login" className="text-forest font-medium hover:text-terra transition-colors">
          ← {t("auth.forgotPassword.backToLogin")}
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-ink mb-2">
            {t("auth.forgotPassword.email")}
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full px-4 py-3 bg-cream border border-line rounded-xl text-ink placeholder:text-ink-soft focus:outline-none focus:border-forest transition-colors"
            placeholder={t("auth.emailPlaceholder")}
          />
        </div>

        {error && (
          <div role="alert" className="px-4 py-3 bg-terra/10 border border-terra/20 rounded-xl text-sm text-terra">
            {error}
          </div>
        )}

        {captcha.widget}
        {captcha.failed && (
          <p className="text-xs text-terra">{t("auth.errors.captchaUnavailable")}</p>
        )}

        <button
          type="submit"
          disabled={loading || !captcha.ready}
          className="w-full btn-primary justify-center disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? t("auth.forgotPassword.loading") : t("auth.forgotPassword.submit")}
        </button>
      </form>
    </AuthLayout>
  );
}

export default function ForgotPasswordPage() {
  return (
    <TranslationProvider>
      <ForgotPasswordForm />
    </TranslationProvider>
  );
}
