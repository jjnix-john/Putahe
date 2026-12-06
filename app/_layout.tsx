import "../global.css";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import {
  router,
  Stack,
  useSegments,
  type ErrorBoundaryProps,
  type Href,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { AuthProvider, useAuth } from "@/stores/AuthContext";
import { RecipeProvider } from "@/stores/RecipeContext";
import { PantryProvider } from "@/stores/PantryContext";
import { ThemeProvider, useTheme } from "@/stores/ThemeContext";
import { initDatabase } from "@/lib/database";
import { supabase } from "@/lib/supabase";
import { THEME } from "@/constants/theme";
import { OfflineBanner } from "@/components/OfflineBanner";
import { SplashLoading } from "@/components/SplashLoading";

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={errorStyles.root}>
      <View style={errorStyles.card}>
        <View style={errorStyles.iconWrap}>
          <Ionicons
            name="alert-circle-outline"
            size={36}
            color={THEME.colors.danger}
          />
        </View>
        <Text style={errorStyles.title}>Something went wrong</Text>
        <Text style={errorStyles.subtitle}>
          Putahe ran into an unexpected error. Your saved recipes and pantry are
          safe.
        </Text>
        {__DEV__ && error?.message ? (
          <Text style={errorStyles.devMsg} numberOfLines={3}>
            {error.message}
          </Text>
        ) : null}
        <Pressable
          style={errorStyles.retryBtn}
          onPress={retry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading screen"
        >
          <Text style={errorStyles.retryText}>Try Again</Text>
        </Pressable>
      </View>
    </View>
  );
}

async function handleAuthDeepLink(url: string) {
  try {
    const [, hashPart = ""] = url.split("#");
    const queryPart = url.includes("?")
      ? url.split("?")[1].split("#")[0]
      : "";
    const hashParams = new URLSearchParams(hashPart);
    const queryParams = new URLSearchParams(queryPart);

    const accessToken =
      hashParams.get("access_token") ?? queryParams.get("access_token");
    const refreshToken =
      hashParams.get("refresh_token") ?? queryParams.get("refresh_token");
    const code = queryParams.get("code") ?? hashParams.get("code");
    const type = hashParams.get("type") ?? queryParams.get("type");

    if (accessToken && refreshToken) {
      await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    } else if (code) {
      await supabase.auth.exchangeCodeForSession(code);
    }

    if (type === "recovery" || url.includes("reset-password")) {
      router.replace("/(auth)/reset-password" as Href);
    }
  } catch {
    // Ignore malformed or unrelated deep links
  }
}

function RootNavigator() {
  const { session, isGuest, loading: authLoading } = useAuth();
  const { colors } = useTheme();
  const segments = useSegments();

  useEffect(() => {
    if (authLoading) return;
    const inAuthGroup = segments[0] === "(auth)";
    const authScreen = segments[1] ?? "";
    const allowedAuthWhileSignedIn =
      authScreen === "companion-setup" || authScreen === "reset-password";

    if (!session && !isGuest && !inAuthGroup) {
      router.replace("/(auth)/sign-in");
    } else if (session && inAuthGroup && !allowedAuthWhileSignedIn) {
      router.replace("/(tabs)");
    }
  }, [authLoading, session, isGuest, segments]);

  return (
    <View style={errorStyles.navContainer}>
      <StatusBar style={colors.isDark ? "light" : "dark"} />
      <OfflineBanner />
      <Stack screenOptions={{ headerShown: false }} />
    </View>
  );
}

export default function RootLayout() {
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    const minDisplay = new Promise((resolve) => setTimeout(resolve, 1400));

    Promise.all([
      initDatabase().catch(() => {
        // Handled gracefully by in-memory fallback
      }),
      minDisplay,
    ]).then(() => {
      if (mounted) setAppReady(true);
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!appReady) return;
    Linking.getInitialURL().then((url) => {
      if (url) handleAuthDeepLink(url);
    });
    const sub = Linking.addEventListener("url", ({ url }) => {
      handleAuthDeepLink(url);
    });
    return () => {
      sub.remove();
    };
  }, [appReady]);

  if (!appReady) {
    return (
      <>
        <StatusBar style="dark" />
        <SplashLoading />
      </>
    );
  }

  return (
    <ThemeProvider>
      <AuthProvider>
        <RecipeProvider>
          <PantryProvider>
            <RootNavigator />
          </PantryProvider>
        </RecipeProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

const errorStyles = StyleSheet.create({
  navContainer: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: THEME.colors.brandSoftBg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: THEME.colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: THEME.colors.border,
    ...THEME.shadow.card,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: THEME.colors.dangerBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    marginBottom: 6,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13.5,
    color: THEME.colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 16,
  },
  devMsg: {
    fontSize: 11.5,
    color: THEME.colors.danger,
    backgroundColor: THEME.colors.dangerBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    marginBottom: 16,
    width: "100%",
  },
  retryBtn: {
    backgroundColor: THEME.colors.brand,
    borderRadius: THEME.radii.pill,
    paddingHorizontal: 28,
    paddingVertical: 12,
  },
  retryText: {
    color: THEME.colors.brandTextOnBrand,
    fontSize: 14.5,
    fontWeight: "800",
  },
});
