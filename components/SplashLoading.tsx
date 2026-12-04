import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { SystemBackground } from "@/components/SystemBackground";

export function SplashLoading() {
  const progress = useSharedValue(0.08);
  const pulse = useSharedValue(1);

  useEffect(() => {
    // Smooth progressive fill animation
    progress.value = withRepeat(
      withSequence(
        withTiming(0.45, {
          duration: 500,
          easing: Easing.out(Easing.cubic),
        }),
        withTiming(0.85, {
          duration: 600,
          easing: Easing.inOut(Easing.quad),
        }),
        withTiming(1, {
          duration: 350,
          easing: Easing.out(Easing.quad),
        }),
        withTiming(0.1, {
          duration: 200,
          easing: Easing.linear,
        })
      ),
      -1,
      false
    );

    // Subtle logo breathing animation
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.04, {
          duration: 900,
          easing: Easing.inOut(Easing.sin),
        }),
        withTiming(0.98, {
          duration: 900,
          easing: Easing.inOut(Easing.sin),
        })
      ),
      -1,
      true
    );

    return () => {
      cancelAnimation(progress);
      cancelAnimation(pulse);
    };
  }, [progress, pulse]);

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <SystemBackground>
      <View style={styles.container}>
        <Animated.View style={[styles.logoWrapper, logoStyle]}>
          <Image
            source={require("../assets/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Progress Bar Only — no extra text */}
        <View style={styles.progressSection}>
          <View style={styles.track}>
            <Animated.View style={[styles.fill, barStyle]} />
          </View>
        </View>
      </View>
    </SystemBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
  },
  logoWrapper: {
    width: 260,
    height: 260,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  progressSection: {
    width: "100%",
    maxWidth: 240,
    alignItems: "center",
  },
  track: {
    width: "100%",
    height: 10,
    backgroundColor: "#EDF0E9",
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#DCE2D5",
  },
  fill: {
    width: "100%",
    height: "100%",
    backgroundColor: "#57E165",
    borderRadius: 999,
    transformOrigin: "left",
  },
});
