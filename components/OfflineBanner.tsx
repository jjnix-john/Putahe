import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { THEME } from "@/constants/theme";
import {
  getOfflineState,
  setOfflineState,
  subscribeOfflineState,
} from "@/lib/network";
import { setNetworkStatusReporter } from "@/lib/security";

export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const [offline, setOffline] = useState<boolean>(() => getOfflineState());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setNetworkStatusReporter(setOfflineState);
    const unsub = subscribeOfflineState((isOff) => {
      setOffline(isOff);
      if (isOff) setDismissed(false);
    });

    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
        setOfflineState(!navigator.onLine);
      }
    });

    return () => {
      setNetworkStatusReporter(null);
      unsub();
      appSub.remove();
    };
  }, []);

  if (!offline || dismissed) return null;

  return (
    <View
      style={[styles.banner, { paddingTop: Math.max(8, insets.top + 4) }]}
      accessibilityRole="alert"
    >
      <Ionicons name="cloud-offline-outline" size={16} color={THEME.colors.warning} />
      <Text style={styles.text} numberOfLines={2}>
        You appear to be offline — cached recipes &amp; saved cookbook remain
        available.
      </Text>
      <Pressable
        onPress={() => setDismissed(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Dismiss offline notice"
      >
        <Ionicons name="close" size={16} color={THEME.colors.warning} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: THEME.colors.warningBg,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.warningBorder,
    paddingHorizontal: 14,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: THEME.colors.warning,
    lineHeight: 16,
  },
});
