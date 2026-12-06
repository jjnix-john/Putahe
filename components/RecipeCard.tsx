import { memo } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, type RecipeCardLayout } from "@/stores/ThemeContext";
import { getRecipeImageSource } from "@/lib/recipeImages";
import type { Recipe } from "@/types/index";

interface RecipeCardProps {
  recipe: Recipe;
  onPress: () => void;
  missingCount?: number;
  matchedCount?: number;
  totalCount?: number;
  isSaved?: boolean;
  onToggleSave?: () => void;
  layoutOverride?: RecipeCardLayout;
}

export const RecipeCard = memo(function RecipeCard({
  recipe,
  onPress,
  missingCount,
  matchedCount,
  totalCount,
  isSaved,
  onToggleSave,
  layoutOverride,
}: RecipeCardProps) {
  const { colors, cardLayout } = useTheme();
  const activeLayout = layoutOverride ?? cardLayout;
  const imageSource = getRecipeImageSource(recipe.thumbnail);

  const hasTime =
    recipe.prepTimeMinutes !== undefined || recipe.cookTimeMinutes !== undefined;
  const totalTime = hasTime
    ? (recipe.prepTimeMinutes ?? 0) + (recipe.cookTimeMinutes ?? 0)
    : null;

  const subtitleParts: string[] = [];
  if (recipe.category) subtitleParts.push(recipe.category);
  if (
    recipe.area &&
    recipe.area.toLowerCase() !== recipe.category?.toLowerCase()
  ) {
    subtitleParts.push(recipe.area);
  }
  const subtitleLine = subtitleParts.join(" · ");

  const hasPantryStatus =
    (matchedCount !== undefined && matchedCount > 0) ||
    (missingCount !== undefined && missingCount > 0);

  function handleBookmarkPress(e: GestureResponderEvent) {
    e.stopPropagation?.();
    onToggleSave?.();
  }

  // ─── 1. 2-Column Grid Card ─────────────────────────────────────────────────
  if (activeLayout === "grid") {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.gridCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Open recipe ${recipe.title}`}
      >
        <View
          style={[
            styles.gridImageWrap,
            { backgroundColor: colors.brandSoftBg },
          ]}
        >
          {imageSource ? (
            <Image
              source={imageSource}
              style={styles.fullImg}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.fallbackCenter}>
              <Ionicons
                name="restaurant-outline"
                size={26}
                color={colors.brandMedium}
              />
            </View>
          )}
          {onToggleSave && (
            <Pressable
              onPress={handleBookmarkPress}
              hitSlop={8}
              style={[
                styles.floatingBookmark,
                { backgroundColor: colors.surfaceTranslucent },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                isSaved ? "Remove from Cookbook" : "Save to Cookbook"
              }
            >
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={15}
                color={isSaved ? colors.brand : colors.textSecondary}
              />
            </Pressable>
          )}
        </View>

        <View style={styles.gridBody}>
          <Text
            style={[styles.gridTitle, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {recipe.title}
          </Text>
          <Text
            style={[styles.gridSubtitle, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {[
              recipe.category || recipe.area,
              totalTime ? `${totalTime}m` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
      </Pressable>
    );
  }

  // ─── 2. Editorial Large Photo Card ─────────────────────────────────────────
  if (activeLayout === "editorial") {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.editorialCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Open recipe ${recipe.title}`}
      >
        <View
          style={[
            styles.editorialImageWrap,
            { backgroundColor: colors.brandSoftBg },
          ]}
        >
          {imageSource ? (
            <Image
              source={imageSource}
              style={styles.fullImg}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.fallbackCenter}>
              <Ionicons
                name="restaurant-outline"
                size={34}
                color={colors.brandMedium}
              />
            </View>
          )}
          {onToggleSave && (
            <Pressable
              onPress={handleBookmarkPress}
              hitSlop={8}
              style={[
                styles.floatingBookmarkLg,
                { backgroundColor: colors.surfaceTranslucent },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                isSaved ? "Remove from Cookbook" : "Save to Cookbook"
              }
            >
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={18}
                color={isSaved ? colors.brand : colors.textPrimary}
              />
            </Pressable>
          )}
        </View>

        <View style={styles.editorialBody}>
          <Text
            style={[styles.editorialTitle, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {recipe.title}
          </Text>

          <View style={styles.editorialMetaRow}>
            {subtitleLine ? (
              <Text
                style={[styles.subtitleText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {subtitleLine}
              </Text>
            ) : null}
            <View style={styles.inlineStats}>
              {totalTime !== null && totalTime > 0 && (
                <View style={styles.statItem}>
                  <Ionicons
                    name="time-outline"
                    size={13}
                    color={colors.textMuted}
                  />
                  <Text style={[styles.statText, { color: colors.textMuted }]}>
                    {totalTime} min
                  </Text>
                </View>
              )}
              {recipe.rating !== undefined && (
                <View style={styles.statItem}>
                  <Ionicons name="star" size={12} color="#D97706" />
                  <Text style={[styles.statText, { color: colors.textMuted }]}>
                    {recipe.rating.toFixed(1)}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {hasPantryStatus && (
            <View style={styles.statusRow}>
              {matchedCount !== undefined && matchedCount > 0 && (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: colors.brandSoftBg },
                  ]}
                >
                  <Text style={[styles.statusText, { color: colors.brand }]}>
                    {totalCount
                      ? `${matchedCount}/${totalCount} matched`
                      : `${matchedCount} matched`}
                  </Text>
                </View>
              )}
              {missingCount !== undefined && missingCount > 0 && (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: colors.warningBg },
                  ]}
                >
                  <Text style={[styles.statusText, { color: colors.warning }]}>
                    {missingCount} missing
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>
    );
  }

  // ─── 3. Default Clean Horizontal Row Card ──────────────────────────────────
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Open recipe ${recipe.title}`}
    >
      <View
        style={[
          styles.rowThumbWrap,
          {
            backgroundColor: colors.brandSoftBg,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        {imageSource ? (
          <Image source={imageSource} style={styles.fullImg} resizeMode="cover" />
        ) : (
          <View style={styles.fallbackCenter}>
            <Ionicons
              name="restaurant-outline"
              size={24}
              color={colors.brandMedium}
            />
          </View>
        )}
      </View>

      <View style={styles.rowContent}>
        <View style={styles.rowTitleBar}>
          <Text
            style={[styles.rowTitle, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {recipe.title}
          </Text>
          {onToggleSave && (
            <Pressable
              onPress={handleBookmarkPress}
              hitSlop={10}
              style={styles.rowBookmark}
              accessibilityRole="button"
              accessibilityLabel={
                isSaved
                  ? `Remove ${recipe.title} from Cookbook`
                  : `Save ${recipe.title} to Cookbook`
              }
              accessibilityState={{ selected: Boolean(isSaved) }}
            >
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={19}
                color={isSaved ? colors.brand : colors.textMuted}
              />
            </Pressable>
          )}
        </View>

        {subtitleLine ? (
          <Text
            style={[styles.subtitleText, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {subtitleLine}
          </Text>
        ) : null}

        {hasPantryStatus ? (
          <View style={styles.statusRow}>
            {matchedCount !== undefined && matchedCount > 0 && (
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: colors.brandSoftBg },
                ]}
              >
                <Text style={[styles.statusText, { color: colors.brand }]}>
                  {totalCount
                    ? `${matchedCount}/${totalCount} matched`
                    : `${matchedCount} matched`}
                </Text>
              </View>
            )}
            {missingCount !== undefined && missingCount > 0 && (
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: colors.warningBg },
                ]}
              >
                <Text style={[styles.statusText, { color: colors.warning }]}>
                  {missingCount} missing
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.rowMeta}>
            {totalTime !== null && totalTime > 0 && (
              <View style={styles.statItem}>
                <Ionicons
                  name="time-outline"
                  size={13}
                  color={colors.textMuted}
                />
                <Text style={[styles.statText, { color: colors.textMuted }]}>
                  {totalTime} min
                </Text>
              </View>
            )}
            {recipe.rating !== undefined && (
              <View style={styles.statItem}>
                <Ionicons name="star" size={12} color="#D97706" />
                <Text style={[styles.statText, { color: colors.textMuted }]}>
                  {recipe.rating.toFixed(1)}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  fullImg: {
    width: "100%",
    height: "100%",
  },
  fallbackCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  // ─── Row layout ────────────────────────────────────────────────────────────
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    elevation: 2,
    shadowColor: "#1F2D1A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  rowThumbWrap: {
    width: 88,
    height: 88,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
  },
  rowContent: {
    flex: 1,
    paddingLeft: 14,
    justifyContent: "center",
  },
  rowTitleBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: "700",
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  rowBookmark: {
    paddingTop: 1,
    paddingLeft: 4,
  },
  subtitleText: {
    fontSize: 13,
    fontWeight: "500",
    marginTop: 4,
    flexShrink: 1,
  },
  rowMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statText: {
    fontSize: 12,
    fontWeight: "600",
  },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700",
  },

  // ─── Editorial Large layout ────────────────────────────────────────────────
  editorialCard: {
    borderRadius: 20,
    marginBottom: 14,
    overflow: "hidden",
    borderWidth: 1,
    elevation: 3,
    shadowColor: "#1F2D1A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  editorialImageWrap: {
    width: "100%",
    height: 176,
    position: "relative",
  },
  floatingBookmarkLg: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  editorialBody: {
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  editorialTitle: {
    fontSize: 16.5,
    fontWeight: "800",
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  editorialMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 4,
  },
  inlineStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  // ─── 2-Column Grid layout ──────────────────────────────────────────────────
  gridCard: {
    flex: 1,
    borderRadius: 18,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    elevation: 2,
    shadowColor: "#1F2D1A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  gridImageWrap: {
    width: "100%",
    height: 124,
    position: "relative",
  },
  floatingBookmark: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  gridBody: {
    padding: 10,
  },
  gridTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    lineHeight: 18,
  },
  gridSubtitle: {
    fontSize: 11.5,
    fontWeight: "500",
    marginTop: 4,
  },
});
