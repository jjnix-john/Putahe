import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  CARD_LAYOUT_OPTIONS,
  THEME_PRESET_LIST,
  useTheme,
} from "@/stores/ThemeContext";

/**
 * Interactive Theme & UI Layout Changer module displayed in the Profile section.
 * Lets users switch color themes (including dark mode) and recipe card layouts live.
 */
export function AppearanceCard() {
  const { themeId, colors, cardLayout, setThemeId, setCardLayout } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceSoft,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Ionicons
          name="color-palette-outline"
          size={16}
          color={colors.brand}
        />
        <Text style={[styles.heading, { color: colors.textPrimary }]}>
          Theme &amp; Layout
        </Text>
      </View>

      {/* Color Theme Swatches */}
      <Text style={[styles.label, { color: colors.textSecondary }]}>
        Color Theme
      </Text>
      <View style={styles.swatchRow}>
        {THEME_PRESET_LIST.map((preset) => {
          const active = themeId === preset.id;
          return (
            <Pressable
              key={preset.id}
              onPress={() => setThemeId(preset.id)}
              style={[
                styles.swatchChip,
                {
                  backgroundColor: active
                    ? colors.brandSoftBg
                    : colors.surface,
                  borderColor: active ? colors.brand : colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${preset.label} theme`}
              accessibilityState={{ selected: active }}
            >
              <View
                style={[
                  styles.colorDot,
                  {
                    backgroundColor: preset.swatch,
                    borderColor: preset.isDark ? "#6BD178" : "rgba(0,0,0,0.08)",
                  },
                ]}
              >
                {active && (
                  <Ionicons
                    name="checkmark"
                    size={11}
                    color={preset.isDark ? "#6BD178" : "#FFFFFF"}
                  />
                )}
              </View>
              <Text
                style={[
                  styles.swatchText,
                  {
                    color: active ? colors.brand : colors.textPrimary,
                  },
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Recipe Card UI Layout Switcher */}
      <Text
        style={[
          styles.label,
          { color: colors.textSecondary, marginTop: 12 },
        ]}
      >
        Recipe Cards
      </Text>
      <View style={styles.layoutRow}>
        {CARD_LAYOUT_OPTIONS.map((opt) => {
          const active = cardLayout === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={() => setCardLayout(opt.id)}
              style={[
                styles.layoutBtn,
                {
                  backgroundColor: active ? colors.brand : colors.surface,
                  borderColor: active ? colors.brand : colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Use ${opt.label} recipe card layout`}
              accessibilityState={{ selected: active }}
            >
              <Ionicons
                name={opt.icon}
                size={15}
                color={active ? colors.brandTextOnBrand : colors.textSecondary}
              />
              <Text
                style={[
                  styles.layoutBtnText,
                  {
                    color: active
                      ? colors.brandTextOnBrand
                      : colors.textPrimary,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginTop: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  heading: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  label: {
    fontSize: 11.5,
    fontWeight: "700",
    marginBottom: 7,
  },
  swatchRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  swatchChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  colorDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchText: {
    fontSize: 12,
    fontWeight: "700",
  },
  layoutRow: {
    flexDirection: "row",
    gap: 8,
  },
  layoutBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  layoutBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
