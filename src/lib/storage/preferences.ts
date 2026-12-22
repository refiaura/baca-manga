"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ImageQuality } from "@/lib/providers/types";

export type ThemeMode = "dark" | "light";
export type PreferredLang = "id" | "en" | "all";
export type ReadingMode = "long-strip" | "single-rtl" | "single-ltr";
export type FitMode = "width" | "height";

interface PreferencesState {
  theme: ThemeMode;
  preferredLang: PreferredLang;
  readingMode: ReadingMode;
  imageQuality: ImageQuality;
  fitMode: FitMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setPreferredLang: (lang: PreferredLang) => void;
  setReadingMode: (mode: ReadingMode) => void;
  setImageQuality: (quality: ImageQuality) => void;
  setFitMode: (fit: FitMode) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      theme: "dark",
      preferredLang: "id",
      readingMode: "long-strip",
      imageQuality: "data-saver",
      fitMode: "width",
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set({ theme: get().theme === "dark" ? "light" : "dark" }),
      setPreferredLang: (preferredLang) => set({ preferredLang }),
      setReadingMode: (readingMode) => set({ readingMode }),
      setImageQuality: (imageQuality) => set({ imageQuality }),
      setFitMode: (fitMode) => set({ fitMode }),
    }),
    {
      name: "baca-manga:prefs:v1",
    }
  )
);
