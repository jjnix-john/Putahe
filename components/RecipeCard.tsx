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
import { THEME } from "@/constants/theme";
import type { Recipe } from "@/types/index";

interface RecipeCardProps {
  recipe: Recipe;
  onPress: () => void;
  missingCount?: number;
  matchedCount?: number;
  totalCount?: number;
  isSaved?: boolean;
  onToggleSave?: () => void;
}

export const RecipeCard = memo(function RecipeCard({
  recipe,
  onPress,
  missingCount,
  matchedCount,
  totalCount,
  isSaved,
  onToggleSave,
}: RecipeCardProps) {
  const hasTime =
    recipe.prepTimeMinutes !== undefined || recipe.cookTimeMinutes !== undefined;
  const totalTime = hasTime
    ? (recipe.prepTimeMinutes ?? 0) + (recipe.cookTimeMinutes ?? 0)
    : null;
  const rating = recipe.rating;
  const difficulty = recipe.difficulty;

  function handleBookmarkPress(e: GestureResponderEvent) {
    e.stopPropagation?.();
    onToggleSave?.();
  }

  return (
    <Pressable
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`Open recipe ${recipe.title}`}
    >
      {/* Thumbnail with optional rating pill */}
      <View style={styles.thumbWrapper}>
        {recipe.thumbnail ? (
          <Image
            source={{ uri: recipe.thumbnail }}
            style={styles.thumb}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.thumbFallback}>
            <Ionicons
              name="restaurant-outline"
              size={28}
              color={THEME.colors.textMuted}
            />
          </View>
        )}
        {rating !== undefined && (
          <View style={styles.ratingPill}>
            <Ionicons name="star" size={10} color="#D97706" />
            <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
          </View>
        )}
      </View>

      {/* Content */}
      <View style={styles.info}>
        <View style={styles.topRow}>
          <Text style={styles.title} numberOfLines={2}>
            {recipe.title}
          </Text>
          {onToggleSave && (
            <Pressable
              onPress={handleBookmarkPress}
              hitSlop={10}
              style={styles.bookmarkBtn}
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
                color={
                  isSaved ? THEME.colors.brandDark : THEME.colors.textSecondary
                }
              />
            </Pressable>
          )}
        </View>

        {/* Badges */}
        <View style={styles.badgeRow}>
          {recipe.category ? (
            <View style={styles.catBadge}>
              <Text style={styles.catText}>{recipe.category}</Text>
            </View>
          ) : null}
          {recipe.area ? (
            <View style={styles.areaBadge}>
              <Text style={styles.areaText}>{recipe.area}</Text>
            </View>
          ) : null}
          {matchedCount !== undefined && matchedCount > 0 && (
            <View style={styles.matchedBadge}>
              <Text style={styles.matchedText}>
                {totalCount
                  ? `${matchedCount}/${totalCount} in pantry`
                  : `${matchedCount} matched`}
              </Text>
            </View>
          )}
          {missingCount !== undefined && missingCount > 0 && (
            <View style={styles.missingBadge}>
              <Text style={styles.missingText}>{missingCount} missing</Text>
            </View>
          )}
        </View>

        {/* Footer meta: real Cook time, difficulty, and ingredient count */}
        <View style={styles.metaRow}>
          {totalTime !== null && totalTime > 0 && (
            <View style={styles.metaItem}>
              <Ionicons
                name="time-outline"
                size={13}
                color={THEME.colors.textMuted}
              />
              <Text style={styles.metaText}>{totalTime} min</Text>
            </View>
          )}
          {totalTime !== null && totalTime > 0 && difficulty && (
            <View style={styles.metaDot} />
          )}
          {difficulty ? (
            <View style={styles.metaItem}>
              <Ionicons
                name="flame-outline"
                size={13}
                color={THEME.colors.textMuted}
              />
              <Text style={styles.metaText}>{difficulty}</Text>
            </View>
          ) : null}
          {recipe.ingredients.length > 0 && (
            <>
              {(totalTime !== null && totalTime > 0) || difficulty ? (
                <View style={styles.metaDot} />
              ) : null}
              <Text style={styles.metaText}>
                {recipe.ingredients.length} items
              </Text>
            </>
          )}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    borderRadius: 20,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E4EAE0",
    elevation: 3,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
  },
  thumbWrapper: {
    width: 106,
    height: 112,
    position: "relative",
  },
  thumb: {
    width: "100%",
    height: "100%",
  },
  thumbFallback: {
    width: "100%",
    height: "100%",
    backgroundColor: "#EDF2EA",
    alignItems: "center",
    justifyContent: "center",
  },
  ratingPill: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    gap: 3,
  },
  ratingText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#504B3A",
  },
  info: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    justifyContent: "space-between",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 6,
  },
  title: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: "800",
    color: "#504B3A",
    lineHeight: 19,
  },
  bookmarkBtn: {
    padding: 2,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  catBadge: {
    backgroundColor: THEME.colors.brandSoftBg,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  catText: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.colors.brand,
  },
  areaBadge: {
    backgroundColor: "#F2F4EF",
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  areaText: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  matchedBadge: {
    backgroundColor: THEME.colors.brandSoftBg,
    borderColor: THEME.colors.brandLight,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  matchedText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: THEME.colors.brand,
  },
  missingBadge: {
    backgroundColor: "#FEF3C7",
    borderColor: "#FDE68A",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  missingText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#B45309",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
    gap: 6,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  metaText: {
    fontSize: 11.5,
    color: "#646F58",
    fontWeight: "600",
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "#7D8570",
  },
});
