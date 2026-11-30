"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { useToast } from "@/lib/hooks/useToast";
import { TranslationProvider, useTranslation } from "@/lib/i18n";

function ResetPasswordForm() {
  const router = useRouter();
  const { t } = useTranslation();
  const { toast } = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(t("auth.errors.weakPassword"));
      return;
    }
    if (password !== confirm) {
      setError(t("auth.errors.passwordsDontMatch"));
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      setError(
        updateError.message.toLowerCase().includes("password")
          ? t("auth.errors.weakPassword")
          : t("auth.errors.unknown")
      );
      setLoading(false);
      return;
    }

    toast.success(t("auth.resetPassword.success"));
    router.push("/login");
  };

  return (
    <AuthLayout
      title={t("auth.resetPassword.title")}
      subtitle={t("auth.resetPassword.subtitle")}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-ink mb-2"
          >
            {t("auth.resetPassword.newPassword")}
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

        <div>
          <label
            htmlFor="confirm"
            className="block text-sm font-medium text-ink mb-2"
          >
            {t("auth.resetPassword.confirmPassword")}
          </label>
          <input
            id="confirm"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            autoComplete="new-password"
            className="w-full px-4 py-3 bg-cream border border-line rounded-xl text-ink placeholder:text-ink-soft focus:outline-none focus:border-forest transition-colors"
            placeholder={t("auth.resetPassword.confirmPlaceholder")}
          />
        </div>

        {error && (
          <div role="alert" className="px-4 py-3 bg-terra/10 border border-terra/20 rounded-xl text-sm text-terra">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full btn-primary justify-center disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? t("auth.resetPassword.loading") : t("auth.resetPassword.submit")}
        </button>
      </form>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <TranslationProvider>
      <ResetPasswordForm />
    </TranslationProvider>
  );
}
