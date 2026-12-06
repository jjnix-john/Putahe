import { useEffect } from "react";
import { router, Stack, useSegments } from "expo-router";
import { useAuth } from "@/stores/AuthContext";

const ALLOWED_WHILE_AUTHENTICATED = new Set([
  "companion-setup",
  "reset-password",
]);

export default function AuthLayout() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const currentAuthScreen = segments[1] ?? "";
  const shouldRedirect =
    !loading &&
    Boolean(session) &&
    !ALLOWED_WHILE_AUTHENTICATED.has(currentAuthScreen);

  useEffect(() => {
    if (shouldRedirect) {
      router.replace("/(tabs)");
    }
  }, [shouldRedirect]);

  if (shouldRedirect) {
    return null;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
      }}
    />
  );
}
