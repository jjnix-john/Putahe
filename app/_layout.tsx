import "../global.css";
import { useEffect, useState } from "react";
import * as Linking from "expo-linking";
import { router, Stack, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "@/stores/AuthContext";
import { RecipeProvider } from "@/stores/RecipeContext";
import { PantryProvider } from "@/stores/PantryContext";
import { initDatabase } from "@/lib/database";
import { supabase } from "@/lib/supabase";
import { SplashLoading } from "@/components/SplashLoading";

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
  const segments = useSegments();

  useEffect(() => {
    if (authLoading) return;
    const inAuthGroup = segments[0] === "(auth)";
    if (!session && !isGuest && !inAuthGroup) {
      router.replace("/(auth)/sign-in");
    }
  }, [authLoading, session, isGuest, segments]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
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
    <AuthProvider>
      <RecipeProvider>
        <PantryProvider>
          <RootNavigator />
        </PantryProvider>
      </RecipeProvider>
    </AuthProvider>
  );
}
