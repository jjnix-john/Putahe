import type { ReactNode } from "react";
import { ImageBackground, StyleSheet, View, type ViewStyle } from "react-native";
import { useTheme } from "@/stores/ThemeContext";

interface SystemBackgroundProps {
  children: ReactNode;
  style?: ViewStyle;
}

/**
 * Full-screen system background adapting smoothly to the active Theme preset
 * (soft botanical watercolor for light themes; deep forest slate for Midnight dark mode).
 */
export function SystemBackground({ children, style }: SystemBackgroundProps) {
  const { colors } = useTheme();

  if (colors.isDark) {
    return (
      <View style={[styles.container, { backgroundColor: colors.canvas }, style]}>
        <View style={styles.overlay}>{children}</View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.canvas }, style]}>
      <ImageBackground
        source={require("../assets/system-bg.jpg")}
        style={styles.bgImage}
        imageStyle={styles.imageStyle}
        resizeMode="cover"
      >
        <View style={[styles.overlay, { backgroundColor: colors.bgTint }]}>
          {children}
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  bgImage: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  imageStyle: {
    opacity: 1,
  },
  overlay: {
    flex: 1,
  },
});
