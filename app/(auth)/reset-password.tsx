import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { toSafeErrorMessage } from "@/lib/security";
import { SystemBackground } from "@/components/SystemBackground";

export default function ResetPasswordScreen() {
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      setHasRecoverySession(Boolean(session));
      setCheckingSession(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        if (event === "PASSWORD_RECOVERY" || session) {
          setHasRecoverySession(true);
          setCheckingSession(false);
        }
      }
    );
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleUpdatePassword() {
    if (loading) return;
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password,
      });
      if (updateErr) throw updateErr;
      setUpdated(true);
    } catch (e: unknown) {
      setError(
        toSafeErrorMessage(
          e,
          "Could not update your password. Please open the reset link again."
        )
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SystemBackground>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(24, insets.top + 12),
              paddingBottom: Math.max(32, insets.bottom + 16),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              style={styles.backButton}
              onPress={() => router.replace("/(auth)/sign-in")}
            >
              <Ionicons name="chevron-back" size={20} color="#504B3A" />
            </Pressable>
          </View>

          <View style={styles.formContainer}>
            <View style={styles.headerSection}>
              <Text style={styles.title}>Reset Password</Text>
              <Text style={styles.subtitle}>
                Choose a strong new password for your Putahe account.
              </Text>
            </View>

            {error && (
              <View style={styles.errorBanner}>
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color="#B91C1C"
                />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {checkingSession ? (
              <View style={styles.checkingBox}>
                <ActivityIndicator color="#55903B" size="small" />
                <Text style={styles.subtitle}>Verifying reset link…</Text>
              </View>
            ) : !hasRecoverySession ? (
              <View style={styles.successBox}>
                <View style={styles.errorBanner}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color="#B91C1C"
                  />
                  <Text style={styles.errorText}>
                    This password reset link is missing or has expired. Please
                    request a new reset link.
                  </Text>
                </View>
                <Pressable
                  style={styles.primaryButton}
                  onPress={() => router.replace("/(auth)/forgot-password")}
                >
                  <Text style={styles.primaryButtonText}>
                    Request New Reset Link
                  </Text>
                </Pressable>
              </View>
            ) : updated ? (
              <View style={styles.successBox}>
                <View style={styles.sentBanner}>
                  <Ionicons name="checkmark-circle" size={22} color="#55903B" />
                  <Text style={styles.sentText}>
                    Your password has been updated! You can continue to Putahe.
                  </Text>
                </View>
                <Pressable
                  style={styles.primaryButton}
                  onPress={() => router.replace("/(tabs)")}
                >
                  <Text style={styles.primaryButtonText}>Continue</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.pillInputContainer}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="lock-closed" size={16} color="#504B3A" />
                  </View>
                  <TextInput
                    style={styles.input}
                    placeholder="New password (min. 8 characters)"
                    placeholderTextColor="#7D8570"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoComplete="new-password"
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={10}
                    style={styles.eyeButton}
                  >
                    <Ionicons
                      name={showPassword ? "eye-outline" : "eye-off-outline"}
                      size={20}
                      color="#7D8570"
                    />
                  </Pressable>
                </View>

                <View style={styles.pillInputContainer}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="lock-closed" size={16} color="#504B3A" />
                  </View>
                  <TextInput
                    style={styles.input}
                    placeholder="Confirm new password"
                    placeholderTextColor="#7D8570"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showPassword}
                    autoComplete="new-password"
                    onSubmitEditing={handleUpdatePassword}
                  />
                </View>

                <View style={styles.primaryButtonWrapper}>
                  <Pressable
                    style={styles.primaryButton}
                    onPress={handleUpdatePassword}
                    disabled={loading}
                    android_ripple={{ color: "rgba(80,75,58,0.15)" }}
                  >
                    {loading ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.primaryButtonText}>
                        Update Password
                      </Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SystemBackground>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 52,
    paddingBottom: 48,
    justifyContent: "center",
  },
  topBar: {
    width: "100%",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E4E8DF",
    elevation: 3,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  formContainer: {
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 28,
    borderWidth: 1,
    borderColor: "#E6EAE1",
    elevation: 4,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
  },
  headerSection: {
    alignItems: "center",
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#504B3A",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: "#7D8570",
    textAlign: "center",
    lineHeight: 19,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  errorText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 12.5,
  },
  successBox: {
    gap: 14,
  },
  checkingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 18,
    gap: 10,
  },
  sentBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E4F4E1",
    borderColor: "#A5C695",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  sentText: {
    flex: 1,
    color: "#504B3A",
    fontSize: 13,
    fontWeight: "600",
  },
  pillInputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#DCE2D5",
    elevation: 2,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#E4F4E1",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: "#504B3A",
    fontWeight: "500",
  },
  eyeButton: {
    paddingLeft: 8,
    paddingVertical: 4,
  },
  primaryButtonWrapper: {
    width: "100%",
    borderRadius: 999,
    overflow: "hidden",
    marginTop: 6,
    elevation: 4,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  primaryButton: {
    width: "100%",
    height: 52,
    backgroundColor: "#55903B",
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#477A31",
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
