export const PALETTE = {
  forest: "#55903B",
  garden: "#7EAF67",
  sage: "#A5C695",
  mist: "#C8DCBE",
  mint: "#E4F4E1",
  white: "#FFFFFF",
} as const;

export const THEME = {
  palette: PALETTE,
  colors: {
    brand: PALETTE.forest, // #55903B — Primary CTAs & active accents
    brandMedium: PALETTE.garden, // #7EAF67 — Secondary accent, loaders, toggles
    brandLight: PALETTE.sage, // #A5C695 — Soft highlights & tracks
    brandBorder: "#477A31",
    brandDark: PALETTE.forest,
    brandTextOnBrand: PALETTE.white, // Crisp white text on #55903B buttons
    brandSoftBg: PALETTE.mint, // #E4F4E1 — Soft tinted pills & badges
    brandSoftBorder: PALETTE.mist, // #C8DCBE — Soft tinted borders

    textPrimary: "#2D3B26",
    textSecondary: "#4F6347",
    textMuted: "#5E7355",

    surface: PALETTE.white,
    surfaceTranslucent: "rgba(255, 255, 255, 0.95)",
    surfaceSoft: "#F3FAF1",

    border: PALETTE.mist, // #C8DCBE
    borderSubtle: PALETTE.mint, // #E4F4E1

    danger: "#B91C1C",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",

    warning: "#B45309",
    warningBg: "#FEF3C7",
    warningBorder: "#FDE68A",
  },
  radii: {
    sm: 10,
    md: 14,
    lg: 20,
    xl: 28,
    pill: 999,
  },
  shadow: {
    subtle: {
      elevation: 2,
      shadowColor: "#2D3B26",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
    },
    card: {
      elevation: 4,
      shadowColor: "#2D3B26",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
    },
  },
} as const;
