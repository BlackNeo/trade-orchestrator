import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useLocation } from "react-router";
import { detectLocale, t as translate, type Locale, DEFAULT_LOCALE } from "@/lib/i18n";

interface I18nContextType {
  locale: Locale;
  t: (key: string, replacements?: Record<string, string>) => string;
}

const I18nContext = createContext<I18nContextType>({
  locale: DEFAULT_LOCALE,
  t: (key) => key,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const locale = useMemo(() => detectLocale(location.pathname), [location.pathname]);

  const value = useMemo<I18nContextType>(
    () => ({
      locale,
      t: (key: string, replacements?: Record<string, string>) => translate(locale, key, replacements),
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextType {
  return useContext(I18nContext);
}
