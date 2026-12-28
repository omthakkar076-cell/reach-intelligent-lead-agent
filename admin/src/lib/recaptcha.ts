/**
 * Reusable Google reCAPTCHA v3 loader & fresh-token generator for Vite/React.
 * Reads NEXT_PUBLIC_RECAPTCHA_SITE_KEY (enabled via envPrefix in vite.config.ts).
 */
declare global {
  interface Window {
    grecaptcha?: {
      ready: (cb: () => void) => void;
      execute: (siteKey: string, opts: { action: string }) => Promise<string>;
    };
  }
}

const SITE_KEY = String(
  (import.meta.env as Record<string, string | undefined>).NEXT_PUBLIC_RECAPTCHA_SITE_KEY ||
    (import.meta.env as Record<string, string | undefined>).VITE_RECAPTCHA_SITE_KEY ||
    (import.meta.env as Record<string, string | undefined>).RECAPTCHA_SITE_KEY ||
    ""
).trim();

let _scriptPromise: Promise<void> | null = null;

function loadRecaptchaScript(): Promise<void> {
  if (!SITE_KEY) return Promise.resolve();
  if (typeof window === "undefined") return Promise.resolve();
  if (window.grecaptcha?.execute) return Promise.resolve();
  if (_scriptPromise) return _scriptPromise;

  _scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-recaptcha-v3='1']");
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("reCAPTCHA failed to load")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(SITE_KEY)}`;
    script.async = true;
    script.defer = true;
    script.dataset.recaptchaV3 = "1";
    script.onload = () => resolve();
    script.onerror = () => {
      _scriptPromise = null;
      reject(new Error("Unable to load Google reCAPTCHA v3. Please check your connection."));
    };
    document.head.appendChild(script);
  });

  return _scriptPromise;
}

export function isRecaptchaConfigured(): boolean {
  return Boolean(SITE_KEY);
}

/** Generate a fresh single-use reCAPTCHA v3 token immediately before a protected action. */
export async function getRecaptchaToken(action: string): Promise<string | undefined> {
  if (!SITE_KEY) return undefined;
  await loadRecaptchaScript();
  if (!window.grecaptcha) {
    throw new Error("Security check unavailable. Please disable ad blockers or retry.");
  }
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Security check timed out.")), 10_000);
    window.grecaptcha!.ready(() => {
      window.grecaptcha!
        .execute(SITE_KEY, { action })
        .then((tok) => {
          window.clearTimeout(timer);
          resolve(tok);
        })
        .catch((err) => {
          window.clearTimeout(timer);
          reject(err || new Error("Security verification failed."));
        });
    });
  });
}
