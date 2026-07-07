import React, { createContext, useContext, useState, useCallback } from 'react';
import zhCN from '../locales/zh-CN.json';
import enUS from '../locales/en-US.json';

type Language = 'zh-CN' | 'en-US';
type Translations = typeof zhCN;

interface TranslationContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string | undefined;
}

const translations: Record<Language, Translations> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

const TranslationContext = createContext<TranslationContextType | undefined>(undefined);

export const TranslationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('liteknow-language') as Language;
    return saved || 'zh-CN';
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('liteknow-language', lang);
    document.documentElement.lang = lang;
  }, []);

  const t = useCallback(
    (key: string): string | undefined => {
      const keys = key.split('.');
      let value: any = translations[language];
      for (const k of keys) {
        value = value?.[k];
      }
      return typeof value === 'string' ? value : undefined;
    },
    [language]
  );

  return (
    <TranslationContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </TranslationContext.Provider>
  );
};

export const useTranslation = () => {
  const context = useContext(TranslationContext);
  if (!context) {
    throw new Error('useTranslation must be used within TranslationProvider');
  }
  return context;
};
