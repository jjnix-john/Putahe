export const THEME = {
  colors: {
    brand: "#57E165",
    brandBorder: "#46C953",
    brandDark: "#248232",
    brandSoftBg: "#EEFBF0",
    brandSoftBorder: "#CDEFD2",

    textPrimary: "#504B3A",
    textSecondary: "#5A6450", // >= 5.7:1 contrast on #FFFFFF (WCAG AA)
    textMuted: "#646F58", // >= 5.1:1 contrast on #FFFFFF (WCAG AA)

    surface: "#FFFFFF",
    surfaceTranslucent: "rgba(255, 255, 255, 0.94)",
    surfaceSoft: "#F6F8F4",

    border: "#DCE4D8",
    borderSubtle: "#EDF1EA",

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
      shadowColor: "#504B3A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
    },
    card: {
      elevation: 4,
      shadowColor: "#504B3A",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
    },
  },
} as const;
