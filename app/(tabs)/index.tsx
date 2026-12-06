import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useRecipes } from "@/stores/RecipeContext";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import { THEME } from "@/constants/theme";
import { getCompanionMoodImage, getCompanionOption } from "@/lib/companions";
import { formatChefName } from "@/lib/format";
import { getRecipeImageSource } from "@/lib/recipeImages";
import { RecipeCard } from "@/components/RecipeCard";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { Recipe } from "@/types/index";

const GUEST_RECIPE_LIMIT = 20;

export default function DiscoverScreen() {
  const {
    results,
    catalog,
    categories,
    selectedCategory,
    loading,
    catalogLoading,
    error,
    search,
    loadCatalog,
    selectCategory,
    clearResults,
    saveRecipe,
    removeSavedRecipe,
    isRecipeSaved,
  } = useRecipes();

  const { session, companion, defaultCompanionIconId } = useAuth();
  const { colors, cardLayout } = useTheme();
  const isGuestMode = !session;
  const activeCompanionIconId = companion?.iconId ?? defaultCompanionIconId;
  const companionOption = getCompanionOption(activeCompanionIconId);

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const handleSearch = useCallback(
    (overrideQuery?: string) => {
      const q = (overrideQuery ?? query).trim();
      if (!q) {
        setSubmittedQuery("");
        clearResults();
        return;
      }
      setSubmittedQuery(q);
      search(q);
    },
    [query, search, clearResults]
  );

  const handleClear = useCallback(() => {
    setQuery("");
    setSubmittedQuery("");
    clearResults();
  }, [clearResults]);

  const handleSelectRecipe = useCallback((recipe: Recipe) => {
    router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } });
  }, []);

  const handleToggleSave = useCallback(
    async (recipe: Recipe) => {
      try {
        if (isRecipeSaved(recipe.id)) {
          await removeSavedRecipe(recipe.id);
        } else {
          await saveRecipe(recipe);
        }
      } catch {
        // non-fatal
      }
    },
    [isRecipeSaved, removeSavedRecipe, saveRecipe]
  );

  const visibleCatalog = useMemo(
    () => (isGuestMode ? catalog.slice(0, GUEST_RECIPE_LIMIT) : catalog),
    [catalog, isGuestMode]
  );

  const visibleResults = useMemo(
    () => (isGuestMode ? results.slice(0, GUEST_RECIPE_LIMIT) : results),
    [results, isGuestMode]
  );

  const filteredCatalog = useMemo(() => {
    if (selectedCategory === "All") return visibleCatalog;
    const catLower = selectedCategory.toLowerCase();
    return visibleCatalog.filter(
      (r) =>
        r.category.toLowerCase() === catLower ||
        r.area.toLowerCase() === catLower ||
        (r.tags ?? []).some((t) => t.toLowerCase() === catLower)
    );
  }, [visibleCatalog, selectedCategory]);

  const featuredRecipes = useMemo(() => {
    return visibleCatalog.slice(0, 8);
  }, [visibleCatalog]);

  const isSearching = submittedQuery.length > 0;
  const displayedRecipes = isSearching ? visibleResults : filteredCatalog;

  // Dynamic companion mood in the Discover header based on live app state
  const headerMood =
    loading || catalogLoading
      ? "curious"
      : error
        ? "sad"
        : isSearching && visibleResults.length === 0
          ? "sad"
          : isSearching && visibleResults.length > 0
            ? "discovering"
            : selectedCategory !== "All"
              ? "amazed"
              : "happy";

  async function handleRefresh() {
    setRefreshing(true);
    await loadCatalog(true);
    setRefreshing(false);
  }

  return (
    <SystemBackground>
      <View style={styles.root}>
        {/* Top Header Card with Cooking Companion */}
        <View
          style={[
            styles.topHeader,
            {
              backgroundColor: colors.surfaceTranslucent,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <View style={styles.companionBanner}>
            <Pressable
              onPress={() => router.push("/(auth)/companion-setup")}
              style={styles.companionRow}
            >
              <View
                style={[
                  styles.companionAvatarBox,
                  {
                    borderColor: companionOption.accentColor,
                    backgroundColor: companionOption.badgeBg,
                  },
                ]}
              >
                <Image
                  source={getCompanionMoodImage(activeCompanionIconId, headerMood)}
                  style={styles.companionAvatar}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.companionTextBox}>
                <View style={styles.greetingTagRow}>
                  <Text
                    style={[styles.headerTitle, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {companion?.name
                      ? formatChefName(companion.name)
                      : "Name your companion"}
                  </Text>
                  <Ionicons name="pencil" size={12} color={colors.textSecondary} />
                </View>
              </View>
            </Pressable>

            <Pressable
              style={[styles.snapQuickBtn, { backgroundColor: colors.brand }]}
              onPress={() => router.push("/(tabs)/snap")}
              accessibilityRole="button"
              accessibilityLabel="Snap a dish photo"
            >
              <Ionicons name="camera" size={18} color={colors.brandTextOnBrand} />
            </Pressable>
          </View>

          {/* Search Bar */}
          <View style={styles.searchRow}>
            <View
              style={[
                styles.searchPill,
                {
                  backgroundColor: colors.surfaceSoft,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="search"
                size={18}
                color={colors.textSecondary}
                style={{ marginRight: 8 }}
              />
              <TextInput
                style={[styles.searchInput, { color: colors.textPrimary }]}
                placeholder="Search recipes or ingredients…"
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={(text) => {
                  setQuery(text);
                  if (!text.trim()) {
                    setSubmittedQuery("");
                    clearResults();
                  }
                }}
                onSubmitEditing={() => handleSearch()}
                returnKeyType="search"
                autoCapitalize="none"
              />
              {query.length > 0 && (
                <Pressable
                  onPress={handleClear}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search query"
                >
                  <Ionicons name="close-circle" size={18} color={THEME.colors.textSecondary} />
                </Pressable>
              )}
            </View>
            <Pressable
              style={[styles.searchButton, { backgroundColor: colors.brand }]}
              onPress={() => handleSearch()}
              disabled={loading}
            >
              <Text
                style={[
                  styles.searchButtonText,
                  { color: colors.brandTextOnBrand },
                ]}
              >
                Go
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Main Discover Feed */}
        {loading || (catalogLoading && catalog.length === 0) ? (
          <View style={styles.centerBox}>
            <View style={styles.stateCard}>
              <CompanionReaction
                mood="curious"
                size={105}
                title="Loading recipes…"
              />
              <ActivityIndicator
                size="small"
                color="#7EAF67"
                style={{ marginTop: 12 }}
              />
            </View>
          </View>
        ) : error && catalog.length === 0 ? (
          <View style={styles.centerBox}>
            <View style={styles.stateCard}>
              <CompanionReaction
                mood="sad"
                size={105}
                title="Couldn't load recipes"
                subtitle={error}
              />
              <Pressable
                style={[styles.retryButton, { marginTop: 14 }]}
                onPress={() => loadCatalog(true)}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            key={cardLayout === "grid" ? "discover-grid" : "discover-list"}
            numColumns={cardLayout === "grid" ? 2 : 1}
            columnWrapperStyle={
              cardLayout === "grid" ? { gap: 12 } : undefined
            }
            data={displayedRecipes}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={colors.brand}
                colors={[colors.brand, colors.brandMedium]}
                onRefresh={handleRefresh}
              />
            }
            ListHeaderComponent={
              <View>
                {/* Featured Horizontal Carousel (shown when not actively searching) */}
                {!isSearching && featuredRecipes.length > 0 && (
                  <View style={styles.featuredSection}>
                    <View style={styles.sectionHeaderRow}>
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Featured
                      </Text>
                      <View
                        style={[
                          styles.countBadge,
                          {
                            backgroundColor: colors.brandSoftBg,
                            borderColor: colors.brandSoftBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.countBadgeText,
                            { color: colors.brand },
                          ]}
                        >
                          {isGuestMode
                            ? `${visibleCatalog.length} / ${GUEST_RECIPE_LIMIT}`
                            : `${catalog.length}+`}
                        </Text>
                      </View>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.featuredScroll}
                    >
                      {featuredRecipes.map((item) => {
                        const saved = isRecipeSaved(item.id);
                        const imgSrc = getRecipeImageSource(item.thumbnail);
                        const totalTime =
                          (item.prepTimeMinutes ?? 15) +
                          (item.cookTimeMinutes ?? 25);
                        const subLine = [
                          item.area || item.category,
                          `${totalTime}m`,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <Pressable
                            key={item.id}
                            style={({ pressed }) => [
                              styles.featuredCard,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                              },
                              pressed && { opacity: 0.92 },
                            ]}
                            onPress={() => handleSelectRecipe(item)}
                          >
                            <View
                              style={[
                                styles.featuredThumbFrame,
                                { backgroundColor: colors.brandSoftBg },
                              ]}
                            >
                              {imgSrc ? (
                                <Image
                                  source={imgSrc}
                                  style={styles.featuredImage}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={styles.featuredImageFallback} />
                              )}
                              <Pressable
                                onPress={(e) => {
                                  e.stopPropagation?.();
                                  handleToggleSave(item);
                                }}
                                style={[
                                  styles.featuredSaveCircle,
                                  {
                                    backgroundColor: colors.surfaceTranslucent,
                                  },
                                ]}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel={
                                  saved
                                    ? `Remove ${item.title} from Cookbook`
                                    : `Save ${item.title} to Cookbook`
                                }
                              >
                                <Ionicons
                                  name={saved ? "bookmark" : "bookmark-outline"}
                                  size={15}
                                  color={
                                    saved ? colors.brand : colors.textPrimary
                                  }
                                />
                              </Pressable>
                            </View>

                            <View style={styles.featuredBody}>
                              <Text
                                style={[
                                  styles.featuredTitle,
                                  { color: colors.textPrimary },
                                ]}
                                numberOfLines={2}
                              >
                                {item.title}
                              </Text>
                              <Text
                                style={[
                                  styles.featuredSubtitle,
                                  { color: colors.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {subLine}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {/* Category Filter Pills */}
                <View style={styles.categorySection}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.categoryScroll}
                  >
                    {categories.map((cat) => {
                      const active = selectedCategory === cat && !isSearching;
                      return (
                        <Pressable
                          key={cat}
                          onPress={() => {
                            if (query.trim() || submittedQuery) {
                              setQuery("");
                              setSubmittedQuery("");
                              clearResults();
                            }
                            selectCategory(cat);
                          }}
                          style={[
                            styles.categoryChip,
                            {
                              backgroundColor: active
                                ? colors.brand
                                : colors.surfaceTranslucent,
                              borderColor: active
                                ? colors.brand
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryChipText,
                              {
                                color: active
                                  ? colors.brandTextOnBrand
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {cat}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Feed Heading */}
                <View style={styles.feedHeadingRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {isSearching
                      ? `Results (${displayedRecipes.length})`
                      : selectedCategory === "All"
                        ? "All Recipes"
                        : selectedCategory}
                  </Text>
                  {isSearching && (
                    <Pressable onPress={handleClear}>
                      <Text
                        style={[
                          styles.clearFilterText,
                          { color: colors.brand },
                        ]}
                      >
                        Clear
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <CompanionReaction
                  mood="sad"
                  size={100}
                  title="No dishes found"
                />
              </View>
            }
            ListFooterComponent={
              isGuestMode && displayedRecipes.length > 0 ? (
                <View style={styles.guestUnlockCard}>
                  <Text style={styles.guestUnlockTitle}>
                    Sign in to unlock {Math.max(catalog.length, 50)}+ recipes
                  </Text>
                  <Pressable
                    style={styles.guestUnlockBtn}
                    onPress={() => router.push("/(auth)/sign-in")}
                  >
                    <Text style={styles.guestUnlockBtnText}>Sign In</Text>
                  </Pressable>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <RecipeCard
                recipe={item}
                onPress={() => handleSelectRecipe(item)}
                isSaved={isRecipeSaved(item.id)}
                onToggleSave={() => handleToggleSave(item)}
              />
            )}
          />
        )}
      </View>
    </SystemBackground>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#C8DCBE",
  },
  companionBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  companionRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    marginRight: 10,
  },
  companionAvatarBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 2,
    padding: 2,
    backgroundColor: "#FFFFFF",
    marginRight: 11,
    elevation: 2,
  },
  companionAvatar: {
    width: "100%",
    height: "100%",
    borderRadius: 10,
  },
  companionTextBox: {
    flex: 1,
  },
  greetingTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  greetingLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#646F58",
    letterSpacing: 0.6,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    marginTop: 1,
  },
  snapQuickBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#55903B",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    height: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#C8DCBE",
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: "#2D3B26",
    fontWeight: "500",
  },
  searchButton: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: "#55903B",
    alignItems: "center",
    justifyContent: "center",
  },
  searchButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13.5,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  quickTagsRow: {
    gap: 8,
    paddingBottom: 12,
  },
  quickTagChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 5,
    borderWidth: 1,
    borderColor: "#DCE6D8",
  },
  quickTagText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#504B3A",
  },
  featuredSection: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: "#646F58",
    fontWeight: "500",
  },
  countBadge: {
    backgroundColor: "#E4F4E1",
    borderWidth: 1,
    borderColor: "#A5C695",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#55903B",
  },
  featuredScroll: {
    gap: 12,
    paddingRight: 8,
  },
  featuredCard: {
    width: 176,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    elevation: 2,
    shadowColor: "#1F2D1A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
  },
  featuredThumbFrame: {
    width: "100%",
    height: 118,
    position: "relative",
  },
  featuredImage: {
    width: "100%",
    height: "100%",
  },
  featuredImageFallback: {
    width: "100%",
    height: "100%",
  },
  featuredSaveCircle: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  featuredBody: {
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  featuredTitle: {
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 18,
    letterSpacing: -0.1,
  },
  featuredSubtitle: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 4,
  },
  categorySection: {
    marginBottom: 14,
  },
  categoryScroll: {
    gap: 8,
  },
  categoryChip: {
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#C8DCBE",
  },
  categoryChipActive: {
    backgroundColor: "#55903B",
    borderColor: "#55903B",
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#4F6347",
  },
  categoryChipTextActive: {
    color: "#FFFFFF",
  },
  feedHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  clearFilterText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#646F58",
    textDecorationLine: "underline",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  stateCard: {
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    width: "100%",
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  retryButton: {
    backgroundColor: "#55903B",
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  emptyBox: {
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderRadius: 22,
    padding: 28,
    alignItems: "center",
    marginTop: 12,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  guestUnlockCard: {
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 22,
    padding: 20,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    ...THEME.shadow.subtle,
  },
  guestUnlockBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: THEME.colors.brandSoftBg,
    borderWidth: 1,
    borderColor: THEME.colors.brandSoftBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  guestUnlockBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: THEME.colors.brandDark,
    letterSpacing: 0.4,
  },
  guestUnlockTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    textAlign: "center",
  },
  guestUnlockSub: {
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 14,
  },
  guestUnlockBtn: {
    backgroundColor: THEME.colors.brand,
    borderColor: THEME.colors.brandBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  guestUnlockBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "800",
  },
});
