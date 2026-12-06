import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getDb } from "@/lib/database";

export type ThemePresetId = "forest" | "harvest" | "ocean" | "midnight";
export type RecipeCardLayout = "list" | "editorial" | "grid";

export interface ThemePalette {
  id: ThemePresetId;
  label: string;
  swatch: string;
  isDark: boolean;
  brand: string;
  brandMedium: string;
  brandLight: string;
  brandBorder: string;
  brandTextOnBrand: string;
  brandSoftBg: string;
  brandSoftBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  canvas: string;
  bgTint: string;
  surface: string;
  surfaceTranslucent: string;
  surfaceSoft: string;
  border: string;
  borderSubtle: string;
  danger: string;
  dangerBg: string;
  dangerBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;
}

export const THEME_PRESETS: Record<ThemePresetId, ThemePalette> = {
  forest: {
    id: "forest",
    label: "Forest",
    swatch: "#55903B",
    isDark: false,
    brand: "#55903B",
    brandMedium: "#7EAF67",
    brandLight: "#A5C695",
    brandBorder: "#477A31",
    brandTextOnBrand: "#FFFFFF",
    brandSoftBg: "#E4F4E1",
    brandSoftBorder: "#C8DCBE",
    textPrimary: "#2D3B26",
    textSecondary: "#4F6347",
    textMuted: "#5E7355",
    canvas: "#F6FBF4",
    bgTint: "rgba(255, 255, 255, 0.14)",
    surface: "#FFFFFF",
    surfaceTranslucent: "rgba(255, 255, 255, 0.96)",
    surfaceSoft: "#F3FAF1",
    border: "#C8DCBE",
    borderSubtle: "#E4F4E1",
    danger: "#B91C1C",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",
    warning: "#B45309",
    warningBg: "#FEF3C7",
    warningBorder: "#FDE68A",
  },
  harvest: {
    id: "harvest",
    label: "Harvest",
    swatch: "#C26D2D",
    isDark: false,
    brand: "#C26D2D",
    brandMedium: "#D98A4E",
    brandLight: "#E8B489",
    brandBorder: "#A35821",
    brandTextOnBrand: "#FFFFFF",
    brandSoftBg: "#FDF2E6",
    brandSoftBorder: "#EED5BC",
    textPrimary: "#3A281A",
    textSecondary: "#6B4E37",
    textMuted: "#876951",
    canvas: "#FFFBF6",
    bgTint: "rgba(255, 246, 235, 0.72)",
    surface: "#FFFFFF",
    surfaceTranslucent: "rgba(255, 255, 255, 0.96)",
    surfaceSoft: "#FBF5EE",
    border: "#EAD4BE",
    borderSubtle: "#F7EAE0",
    danger: "#B91C1C",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",
    warning: "#B45309",
    warningBg: "#FEF3C7",
    warningBorder: "#FDE68A",
  },
  ocean: {
    id: "ocean",
    label: "Ocean",
    swatch: "#2A7B76",
    isDark: false,
    brand: "#2A7B76",
    brandMedium: "#4C9C97",
    brandLight: "#8BC2BE",
    brandBorder: "#206460",
    brandTextOnBrand: "#FFFFFF",
    brandSoftBg: "#E3F5F3",
    brandSoftBorder: "#BDDFDC",
    textPrimary: "#1B3332",
    textSecondary: "#456462",
    textMuted: "#5E7E7C",
    canvas: "#F3FAFA",
    bgTint: "rgba(235, 249, 248, 0.68)",
    surface: "#FFFFFF",
    surfaceTranslucent: "rgba(255, 255, 255, 0.96)",
    surfaceSoft: "#EFF8F7",
    border: "#C3E0DD",
    borderSubtle: "#E1F2F0",
    danger: "#B91C1C",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",
    warning: "#B45309",
    warningBg: "#FEF3C7",
    warningBorder: "#FDE68A",
  },
  midnight: {
    id: "midnight",
    label: "Midnight",
    swatch: "#1E2B22",
    isDark: true,
    brand: "#6BD178",
    brandMedium: "#52B360",
    brandLight: "#3B6B44",
    brandBorder: "#56BA63",
    brandTextOnBrand: "#102014",
    brandSoftBg: "#1F2E23",
    brandSoftBorder: "#2E4334",
    textPrimary: "#EDF5EF",
    textSecondary: "#A8BCAE",
    textMuted: "#849A8B",
    canvas: "#101612",
    bgTint: "rgba(16, 22, 18, 0.94)",
    surface: "#19221C",
    surfaceTranslucent: "rgba(25, 34, 28, 0.96)",
    surfaceSoft: "#222E26",
    border: "#2B3A30",
    borderSubtle: "#212E25",
    danger: "#F87171",
    dangerBg: "#2C1818",
    dangerBorder: "#5C2626",
    warning: "#FBBF24",
    warningBg: "#2D2414",
    warningBorder: "#57431D",
  },
};

export const THEME_PRESET_LIST: ThemePalette[] = [
  THEME_PRESETS.forest,
  THEME_PRESETS.harvest,
  THEME_PRESETS.ocean,
  THEME_PRESETS.midnight,
];

export const CARD_LAYOUT_OPTIONS: {
  id: RecipeCardLayout;
  label: string;
  icon: "list-outline" | "albums-outline" | "grid-outline";
}[] = [
  { id: "list", label: "Row", icon: "list-outline" },
  { id: "editorial", label: "Large", icon: "albums-outline" },
  { id: "grid", label: "Grid", icon: "grid-outline" },
];

const UI_PREFS_META_KEY = "ui_preferences";

interface StoredUiPreferences {
  themeId?: ThemePresetId;
  cardLayout?: RecipeCardLayout;
}

interface ThemeContextValue {
  themeId: ThemePresetId;
  colors: ThemePalette;
  cardLayout: RecipeCardLayout;
  setThemeId: (id: ThemePresetId) => void;
  setCardLayout: (layout: RecipeCardLayout) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemePresetId>("forest");
  const [cardLayout, setCardLayoutState] = useState<RecipeCardLayout>("list");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const db = await getDb();
        const row = await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM db_meta WHERE key = ?",
          [UI_PREFS_META_KEY]
        );
        if (!mounted || !row?.value) return;
        const parsed = JSON.parse(row.value) as StoredUiPreferences;
        if (parsed.themeId && parsed.themeId in THEME_PRESETS) {
          setThemeIdState(parsed.themeId);
        }
        if (
          parsed.cardLayout === "list" ||
          parsed.cardLayout === "editorial" ||
          parsed.cardLayout === "grid"
        ) {
          setCardLayoutState(parsed.cardLayout);
        }
      } catch {
        // non-fatal
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistPrefs = useCallback(
    async (nextTheme: ThemePresetId, nextLayout: RecipeCardLayout) => {
      try {
        const db = await getDb();
        await db.runAsync(
          "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
          [
            UI_PREFS_META_KEY,
            JSON.stringify({ themeId: nextTheme, cardLayout: nextLayout }),
          ]
        );
      } catch {
        // non-fatal
      }
    },
    []
  );

  const setThemeId = useCallback(
    (next: ThemePresetId) => {
      setThemeIdState(next);
      void persistPrefs(next, cardLayout);
    },
    [cardLayout, persistPrefs]
  );

  const setCardLayout = useCallback(
    (next: RecipeCardLayout) => {
      setCardLayoutState(next);
      void persistPrefs(themeId, next);
    },
    [themeId, persistPrefs]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      colors: THEME_PRESETS[themeId],
      cardLayout,
      setThemeId,
      setCardLayout,
    }),
    [themeId, cardLayout, setThemeId, setCardLayout]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      themeId: "forest",
      colors: THEME_PRESETS.forest,
      cardLayout: "list",
      setThemeId: () => {},
      setCardLayout: () => {},
    };
  }
  return ctx;
}
