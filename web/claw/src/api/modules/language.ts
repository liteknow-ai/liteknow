import { request } from "../request";

export const settingsApi = {
  getLanguage: async () => ({
    language: localStorage.getItem("language") || navigator.language || "zh",
  }),

  updateLanguage: async (language: string) => {
    localStorage.setItem("language", language);
    return { language };
  },

  getUploadLimit: () =>
    request<{ upload_max_size_mb: number | null }>("/settings/upload-limit")
      .catch(() => ({ upload_max_size_mb: null })),
};

/** @deprecated Use settingsApi instead */
export const languageApi = settingsApi;
