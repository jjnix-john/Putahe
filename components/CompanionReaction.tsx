import { useEffect } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import { formatChefName } from "@/lib/format";
import {
  getCompanionMoodImage,
  getCompanionOption,
  type CompanionMood,
} from "@/lib/companions";

interface CompanionReactionProps {
  mood: CompanionMood;
  title?: string;
  subtitle?: string;
  size?: number;
  compact?: boolean;
  iconIdOverride?: string;
}

/**
 * Renders the user's unique Cooking Companion in one of 6 reaction poses.
 * Never displays a pre-set default name before the user names their companion.
 */
export function CompanionReaction({
  mood,
  title,
  subtitle,
  size = 96,
  compact = false,
  iconIdOverride,
}: CompanionReactionProps) {
  const { companion, defaultCompanionIconId } = useAuth();
  const { colors } = useTheme();
  const activeIconId =
    iconIdOverride ?? companion?.iconId ?? defaultCompanionIconId;
  const option = getCompanionOption(activeIconId);
  const spriteSource = getCompanionMoodImage(activeIconId, mood);
  const customName = companion?.name?.trim()
    ? formatChefName(companion.name)
    : null;

  const floatY = useSharedValue(0);

  useEffect(() => {
    const amplitude = mood === "jumping" ? -8 : mood === "sad" ? 2 : -4;
    const duration = mood === "jumping" ? 450 : 1000;
    floatY.value = withRepeat(
      withSequence(
        withTiming(amplitude, {
          duration,
          easing: Easing.inOut(Easing.sin),
        }),
        withTiming(0, {
          duration,
          easing: Easing.inOut(Easing.sin),
        })
      ),
      -1,
      true
    );
    return () => {
      cancelAnimation(floatY);
    };
  }, [mood, floatY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  if (compact) {
    return (
      <View
        style={[
          styles.compactCard,
          {
            backgroundColor: colors.surfaceTranslucent,
            borderColor: colors.border,
          },
        ]}
      >
        <Animated.View style={animStyle}>
          <Image
            source={spriteSource}
            style={{ width: size, height: size }}
            resizeMode="contain"
          />
        </Animated.View>
        <View style={styles.compactTextCol}>
          {customName ? (
            <Text style={[styles.nameCaption, { color: option.accentColor }]}>
              {customName}
            </Text>
          ) : null}
          {title ? (
            <Text style={[styles.compactTitle, { color: colors.textPrimary }]}>
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text
              style={[styles.compactSubtitle, { color: colors.textSecondary }]}
              numberOfLines={2}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.centerContainer}>
      <Animated.View style={[styles.spriteBox, animStyle]}>
        <Image
          source={spriteSource}
          style={{ width: size, height: size }}
          resizeMode="contain"
        />
      </Animated.View>

      {customName ? (
        <View
          style={[
            styles.namePill,
            { backgroundColor: option.badgeBg },
          ]}
        >
          <Text style={[styles.namePillText, { color: option.accentColor }]}>
            {customName}
          </Text>
        </View>
      ) : null}

      {title ? (
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {title}
        </Text>
      ) : null}
      {subtitle ? (
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  spriteBox: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  namePill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  namePillText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  nameCaption: {
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 2,
    letterSpacing: 0.2,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
    lineHeight: 18,
  },
  compactCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 14,
    elevation: 2,
    shadowColor: "#2D3B26",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  compactTextCol: {
    flex: 1,
    marginLeft: 10,
  },
  compactTitle: {
    fontSize: 14.5,
    fontWeight: "800",
  },
  compactSubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
});
