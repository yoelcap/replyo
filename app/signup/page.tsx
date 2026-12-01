"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase-client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { TranslationProvider, useTranslation } from "@/lib/i18n";
import { useCaptcha, isCaptchaError } from "@/components/auth/Turnstile";
import { renderTags } from "@/lib/rich-text";

function SignupForm() {
  const { t } = useTranslation();
  const captcha = useCaptcha();

  const searchParams = useSearchParams();
  const [name, setName] = useState("");
  // Pre-filled when arriving from the landing page's beta form.
  const [email, setEmail] = useState(() => searchParams.get("email")?.slice(0, 254) ?? "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(t("auth.errors.weakPassword"));
      return;
    }

    setLoading(true);

    const supabase = createClient();
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        captchaToken: captcha.token,
      },
    });
    captcha.reset(); // tokens are single-use

    if (signUpError) {
      const msg = signUpError.message.toLowerCase();
      setError(
        isCaptchaError(signUpError.message)
          ? t("auth.errors.captchaFailed")
          : msg.includes("already registered")
          ? t("auth.errors.emailAlreadyRegistered")
          : msg.includes("password")
          ? t("auth.errors.weakPassword")
          : msg.includes("email")
          ? t("auth.errors.invalidEmail")
          : t("auth.errors.unknown")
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
        title={t("auth.signup.checkEmailTitle")}
        subtitle={t("auth.signup.confirmEmail").replace("{email}", email)}
      >
        <div className="space-y-4">
          <div className="px-4 py-4 bg-forest/5 border border-forest/15 rounded-xl">
            <p className="text-sm text-ink">{t("auth.signup.checkEmailBody")}</p>
          </div>
          <Link
            href="/login"
            className="block text-center text-sm text-forest font-medium hover:text-terra transition-colors"
          >
            {t("auth.signup.backToLogin")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("auth.signup.title")}
      subtitle={t("auth.signup.subtitle")}
      footer={
        <>
          {t("auth.signup.hasAccount")}{" "}
          <Link href="/login" className="text-forest font-medium hover:text-terra transition-colors">
            {t("auth.signup.logIn")}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-ink mb-2">
            {t("auth.signup.fullName")}
          </label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            className="w-full px-4 py-3 bg-cream border border-line rounded-xl text-ink placeholder:text-ink-soft focus:outline-none focus:border-forest transition-colors"
            placeholder={t("auth.signup.namePlaceholder")}
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-ink mb-2">
            {t("auth.signup.email")}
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

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-ink mb-2">
            {t("auth.signup.password")}
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            minLength={8}
            className="w-full px-4 py-3 bg-cream border border-line rounded-xl text-ink placeholder:text-ink-soft focus:outline-none focus:border-forest transition-colors"
            placeholder={t("auth.signup.passwordHint")}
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
          {loading ? t("auth.signup.loading") : t("auth.signup.submit")}
        </button>

        <p className="text-xs text-ink-soft text-center leading-relaxed">
          {renderTags(t("auth.signup.legal"), {
            terms: (text) => (
              <Link href="/terms" className="text-forest hover:text-terra transition-colors">
                {text}
              </Link>
            ),
            privacy: (text) => (
              <Link href="/privacy" className="text-forest hover:text-terra transition-colors">
                {text}
              </Link>
            ),
          })}
        </p>
      </form>
    </AuthLayout>
  );
}

export default function SignupPage() {
  return (
    <TranslationProvider>
      <Suspense>
        <SignupForm />
      </Suspense>
    </TranslationProvider>
  );
}
