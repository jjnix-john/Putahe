import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/stores/AuthContext";
import { usePantry } from "@/stores/PantryContext";
import { useRecipes } from "@/stores/RecipeContext";
import { compressImage, scanPantryIngredients } from "@/lib/snap";
import { toSafeErrorMessage } from "@/lib/security";
import { PantryItem } from "@/components/PantryItem";
import { RecipeCard } from "@/components/RecipeCard";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { AlmostMatch, ReadyMatch, Recipe } from "@/types/index";

type Tab = "pantry" | "matches";

const GUEST_RECIPE_LIMIT = 20;

const COMMON_STAPLES = [
  "Chicken",
  "Garlic",
  "Onion",
  "Egg",
  "Rice",
  "Tomato",
  "Pork",
  "Beef",
  "Potato",
  "Soy Sauce",
  "Pasta",
  "Cheese",
  "Shrimp",
  "Carrot",
];

export default function PantryScreen() {
  const {
    ingredients,
    matchResults,
    loading,
    error,
    addIngredient,
    removeIngredient,
    toggleIngredient,
    findMatches,
  } = usePantry();

  const { session } = useAuth();
  const isGuestMode = !session;
  const { saveRecipe, removeSavedRecipe, isRecipeSaved } = useRecipes();

  const [activeTab, setActiveTab] = useState<Tab>("pantry");
  const [inputValue, setInputValue] = useState("");
  const [scanModalVisible, setScanModalVisible] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lastScanned, setLastScanned] = useState<string[] | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const activeCount = ingredients.filter((i) => i.isActive).length;

  async function runPantryScan(source: "camera" | "gallery") {
    setScanModalVisible(false);
    if (!session) {
      Alert.alert(
        "Sign In Required",
        "Sign in to scan your fridge or ingredients with AI.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Sign In",
            onPress: () => router.push("/(auth)/sign-in"),
          },
        ]
      );
      return;
    }

    setScanError(null);
    setLastScanned(null);

    try {
      let asset: ImagePicker.ImagePickerAsset | undefined;
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (perm.status !== "granted") {
          setScanError("Camera permission is required to scan ingredients.");
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          allowsEditing: true,
          quality: 1,
        });
        if (res.canceled) return;
        asset = res.assets[0];
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (perm.status !== "granted") {
          setScanError("Photo library permission is required.");
          return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          quality: 1,
        });
        if (res.canceled) return;
        asset = res.assets[0];
      }

      if (!asset?.uri) return;

      setScanning(true);
      const compressed = await compressImage(asset.uri);
      const result = await scanPantryIngredients(compressed.base64);

      if (!result.has_ingredients || result.ingredients.length === 0) {
        setScanError("No ingredients detected. Try a clearer photo.");
        return;
      }

      for (const itemName of result.ingredients) {
        await addIngredient(itemName);
      }
      setLastScanned(result.ingredients);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (msg === "AUTH_REQUIRED") {
        setScanError("Please sign in to scan ingredients.");
      } else if (
        msg === "SUPABASE_NOT_CONFIGURED" ||
        msg === "SNAP_SERVICE_UNAVAILABLE"
      ) {
        setScanError("AI Vision service is not configured yet.");
      } else {
        setScanError(
          toSafeErrorMessage(e, "Could not scan ingredients right now.")
        );
      }
    } finally {
      setScanning(false);
    }
  }

  async function handleToggleSave(recipe: Recipe) {
    try {
      if (isRecipeSaved(recipe.id)) {
        await removeSavedRecipe(recipe.id);
      } else {
        await saveRecipe(recipe);
      }
    } catch {
      // non-fatal
    }
  }

  async function handleAdd() {
    const raw = inputValue.trim();
    if (!raw) return;
    setInputValue("");
    // Allow adding comma-separated ingredients at once (deduped case-insensitively)
    const seen = new Set<string>();
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter((p) => {
        if (!p) return false;
        const key = p.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    for (const part of parts) {
      await addIngredient(part);
    }
  }

  async function handleFindMatches() {
    if (activeCount === 0) return;
    setActiveTab("matches");
    await findMatches();
  }

  async function handleSelectTab(tab: Tab) {
    setActiveTab(tab);
    if (tab === "matches") {
      await findMatches();
    }
  }

  type MatchSection =
    | { title: string; type: "ready"; data: ReadyMatch[] }
    | { title: string; type: "almost"; data: AlmostMatch[] };

  const cappedReady = matchResults
    ? isGuestMode
      ? matchResults.ready.slice(0, GUEST_RECIPE_LIMIT)
      : matchResults.ready
    : [];
  const remainingGuestSlots = Math.max(0, GUEST_RECIPE_LIMIT - cappedReady.length);
  const cappedAlmost = matchResults
    ? isGuestMode
      ? matchResults.almost.slice(0, remainingGuestSlots)
      : matchResults.almost
    : [];
  const totalUncappedMatches = matchResults
    ? matchResults.ready.length + matchResults.almost.length
    : 0;

  const sections: MatchSection[] = matchResults
    ? [
        ...(cappedReady.length > 0
          ? [
              {
                title: `✅ Ready to Cook (${cappedReady.length})`,
                type: "ready" as const,
                data: cappedReady,
              },
            ]
          : []),
        ...(cappedAlmost.length > 0
          ? [
              {
                title: `🌿 Cook With Your Ingredients (${cappedAlmost.length})`,
                type: "almost" as const,
                data: cappedAlmost,
              },
            ]
          : []),
      ]
    : [];

  const existingNames = new Set(
    ingredients.map((i) => i.name.toLowerCase())
  );

  const tabBar = (
    <View className="flex-row bg-white/95 border-b border-[#E8ECE4]">
      {(["pantry", "matches"] as Tab[]).map((tab) => (
        <Pressable
          key={tab}
          onPress={() => handleSelectTab(tab)}
          className={`flex-1 py-3 items-center border-b-2 ${
            activeTab === tab ? "border-malachite" : "border-transparent"
          }`}
        >
          <Text
            className={`text-sm font-bold ${
              activeTab === tab ? "text-khaki" : "text-olive-light"
            }`}
          >
            {tab === "pantry"
              ? `My Pantry (${ingredients.filter((i) => i.isActive).length})`
              : "What Can I Cook?"}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  if (activeTab === "pantry") {
    return (
      <SystemBackground>
        <View className="flex-1">
          {tabBar}

          {/* Add ingredient input + Scan Fridge/Ingredients button */}
          <View className="bg-white/95 px-4 pt-3 pb-2.5 border-b border-[#E8ECE4]">
            <View className="flex-row items-center gap-x-2">
              <TextInput
                className="flex-1 border border-[#DCE2D5] rounded-xl px-4 py-2.5 text-khaki bg-white text-sm"
                placeholder="Add ingredients (e.g. Chicken, Garlic)…"
                placeholderTextColor="#7D8570"
                value={inputValue}
                onChangeText={setInputValue}
                onSubmitEditing={handleAdd}
                returnKeyType="done"
                autoCapitalize="words"
              />
              <Pressable
                className="bg-mint border border-mist rounded-xl px-3 py-2.5 active:opacity-75"
                onPress={() => setScanModalVisible(true)}
                disabled={scanning}
                accessibilityRole="button"
                accessibilityLabel="Scan fridge or ingredients"
              >
                {scanning ? (
                  <ActivityIndicator size="small" color="#55903B" />
                ) : (
                  <Ionicons name="scan-outline" size={20} color="#55903B" />
                )}
              </Pressable>
              <Pressable
                className="bg-malachite rounded-xl px-4 py-2.5 active:opacity-80"
                onPress={handleAdd}
                disabled={!inputValue.trim()}
              >
                <Text className="text-white font-bold text-sm">Add</Text>
              </Pressable>
            </View>

            {/* Scan status / result feedback banner */}
            {scanning && (
              <View className="mt-2.5 bg-mint/80 border border-mist rounded-xl px-3 py-2 flex-row items-center gap-x-2">
                <ActivityIndicator size="small" color="#55903B" />
                <Text className="text-xs font-semibold text-khaki">
                  Scanning fridge &amp; recording ingredients…
                </Text>
              </View>
            )}
            {!scanning && scanError && (
              <View className="mt-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 flex-row items-center justify-between gap-x-2">
                <Text className="flex-1 text-xs font-medium text-[#B91C1C]">
                  {scanError}
                </Text>
                <Pressable onPress={() => setScanError(null)} hitSlop={8}>
                  <Ionicons name="close" size={16} color="#B91C1C" />
                </Pressable>
              </View>
            )}
            {!scanning && lastScanned && lastScanned.length > 0 && (
              <View className="mt-2.5 bg-mint border border-sage rounded-xl px-3 py-2 flex-row items-center justify-between gap-x-2">
                <Text className="flex-1 text-xs font-semibold text-khaki" numberOfLines={2}>
                  Added {lastScanned.length}: {lastScanned.join(", ")}
                </Text>
                <Pressable onPress={() => setLastScanned(null)} hitSlop={8}>
                  <Ionicons name="close" size={16} color="#55903B" />
                </Pressable>
              </View>
            )}

            {/* Quick-Add Common Ingredients Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingTop: 10, paddingBottom: 2 }}
            >
              {COMMON_STAPLES.map((staple) => {
                const alreadyAdded = existingNames.has(staple.toLowerCase());
                return (
                  <Pressable
                    key={staple}
                    onPress={() => addIngredient(staple)}
                    disabled={alreadyAdded}
                    className={`px-3 py-1.5 rounded-full border ${
                      alreadyAdded
                        ? "bg-mint border-sage opacity-70"
                        : "bg-white border-mist active:opacity-75"
                    }`}
                  >
                    <Text className="text-xs font-bold text-khaki">
                      {alreadyAdded ? `✓ ${staple}` : `+ ${staple}`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {ingredients.length === 0 ? (
            <View className="flex-1 items-center justify-center px-6">
              <View className="bg-white/95 border border-[#C8DCBE] rounded-3xl p-6 items-center w-full">
                <CompanionReaction
                  mood="curious"
                  size={105}
                  title="Pantry is empty"
                  subtitle="Scan your fridge or add ingredients above."
                />
                <Pressable
                  onPress={() => setScanModalVisible(true)}
                  disabled={scanning}
                  className="mt-4 bg-malachite rounded-full px-6 py-3 flex-row items-center gap-x-2 active:opacity-80"
                >
                  <Ionicons name="scan-outline" size={18} color="#FFFFFF" />
                  <Text className="text-white font-bold text-sm">
                    Scan Fridge / Ingredients
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <FlatList
                data={ingredients}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <PantryItem
                    ingredient={item}
                    onToggle={() => toggleIngredient(item.id)}
                    onDelete={() => removeIngredient(item.id)}
                  />
                )}
                showsVerticalScrollIndicator={false}
              />

              <View className="bg-white/95 border-t border-mist px-4 py-3">
                <Pressable
                  className={`rounded-xl py-3.5 items-center ${
                    loading || activeCount === 0
                      ? "bg-mist opacity-65"
                      : "bg-malachite active:opacity-80"
                  }`}
                  onPress={handleFindMatches}
                  disabled={loading || activeCount === 0}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text
                      className={`font-bold text-base ${
                        activeCount === 0 ? "text-khaki" : "text-white"
                      }`}
                    >
                      Find Recipes ({activeCount})
                    </Text>
                  )}
                </Pressable>
              </View>
            </>
          )}

          {/* Scan Fridge / Ingredients Picker Modal */}
          <Modal
            visible={scanModalVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setScanModalVisible(false)}
          >
            <Pressable
              className="flex-1 bg-black/45 justify-center px-6"
              onPress={() => setScanModalVisible(false)}
            >
              <Pressable
                className="bg-white rounded-3xl p-5 border border-mist"
                onPress={(e) => e.stopPropagation()}
              >
                <Text className="text-lg font-bold text-khaki text-center">
                  Scan Ingredients
                </Text>
                <Text className="text-xs text-olive-light text-center mt-1 mb-4">
                  Snap your fridge or groceries to auto-add to Pantry
                </Text>

                <View className="gap-y-2.5">
                  <Pressable
                    className="bg-malachite rounded-full py-3.5 flex-row items-center justify-center gap-x-2 active:opacity-80"
                    onPress={() => runPantryScan("camera")}
                  >
                    <Ionicons name="camera" size={18} color="#FFFFFF" />
                    <Text className="text-white font-bold text-sm">
                      Take Photo
                    </Text>
                  </Pressable>

                  <Pressable
                    className="bg-mint border border-mist rounded-full py-3.5 flex-row items-center justify-center gap-x-2 active:opacity-75"
                    onPress={() => runPantryScan("gallery")}
                  >
                    <Ionicons name="images-outline" size={18} color="#55903B" />
                    <Text className="text-khaki font-bold text-sm">
                      Choose from Gallery
                    </Text>
                  </Pressable>

                  <Pressable
                    className="py-2.5 items-center"
                    onPress={() => setScanModalVisible(false)}
                  >
                    <Text className="text-olive-light font-semibold text-sm">
                      Cancel
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            </Pressable>
          </Modal>
        </View>
      </SystemBackground>
    );
  }

  return (
    <SystemBackground>
      <View className="flex-1">
        {tabBar}

        {loading && (
          <View className="flex-1 items-center justify-center px-6">
            <View className="bg-white/95 border border-[#C8DCBE] rounded-3xl p-6 items-center w-full">
              <CompanionReaction
                mood="discovering"
                size={105}
                title="Matching recipes…"
              />
              <ActivityIndicator
                size="small"
                color="#7EAF67"
                style={{ marginTop: 12 }}
              />
            </View>
          </View>
        )}

        {!loading && error && (
          <View className="flex-1 items-center justify-center px-6">
            <View className="bg-white/95 border border-[#E2EAE0] rounded-3xl p-6 items-center w-full">
              <CompanionReaction
                mood="sad"
                size={120}
                title="Couldn't match recipes"
                subtitle={error}
              />
              <Pressable
                className="mt-4 bg-malachite rounded-lg px-5 py-2 active:opacity-80"
                onPress={handleFindMatches}
              >
                <Text className="text-white font-bold">Retry</Text>
              </Pressable>
            </View>
          </View>
        )}

        {!loading && !error && (!matchResults || sections.length === 0) && (
          <View className="flex-1 items-center justify-center px-6">
            <View className="bg-white/95 border border-[#C8DCBE] rounded-3xl p-6 items-center w-full">
              <CompanionReaction
                mood={ingredients.length === 0 ? "curious" : "sad"}
                size={105}
                title={
                  ingredients.length === 0
                    ? "Add ingredients first"
                    : "No matches yet"
                }
              />
              <Pressable
                className="mt-4 bg-malachite rounded-full px-7 py-3 active:opacity-80"
                onPress={() => setActiveTab("pantry")}
              >
                <Text className="text-white font-bold">My Pantry</Text>
              </Pressable>
            </View>
          </View>
        )}

        {!loading && !error && sections.length > 0 && (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.recipe.id}
            contentContainerStyle={{ padding: 16 }}
            showsVerticalScrollIndicator={false}
            ListFooterComponent={
              isGuestMode && totalUncappedMatches > GUEST_RECIPE_LIMIT ? (
                <View className="bg-white/95 border border-[#C8DCBE] rounded-3xl p-5 items-center mt-3 mb-4">
                  <Text className="text-khaki font-bold text-sm text-center">
                    Showing {GUEST_RECIPE_LIMIT} of {totalUncappedMatches} matches
                  </Text>
                  <Pressable
                    className="mt-3 bg-malachite rounded-full px-6 py-2.5 active:opacity-80"
                    onPress={() => router.push("/(auth)/sign-in")}
                  >
                    <Text className="text-white font-bold text-sm">Sign In</Text>
                  </Pressable>
                </View>
              ) : undefined
            }
            renderSectionHeader={({ section }) => (
              <View className="bg-white/90 px-3 py-1.5 rounded-lg self-start mb-2 mt-2 border border-[#DCE2D5]">
                <Text className="text-xs font-bold text-khaki">
                  {section.title}
                </Text>
              </View>
            )}
            renderItem={({ item, section }) => {
              const missingCount =
                section.type === "almost"
                  ? (item as AlmostMatch).missing.length
                  : 0;
              const missingList =
                section.type === "almost"
                  ? (item as AlmostMatch).missing
                  : [];

              return (
                <RecipeCard
                  recipe={item.recipe}
                  missingCount={missingCount}
                  matchedCount={item.matchedCount}
                  totalCount={item.totalCount}
                  isSaved={isRecipeSaved(item.recipe.id)}
                  onToggleSave={() => handleToggleSave(item.recipe)}
                  onPress={() =>
                    router.push({
                      pathname: "/recipe/[id]",
                      params:
                        missingList.length > 0
                          ? {
                              id: item.recipe.id,
                              missing: encodeURIComponent(
                                JSON.stringify(missingList)
                              ),
                            }
                          : { id: item.recipe.id },
                    })
                  }
                />
              );
            }}
          />
        )}
      </View>
    </SystemBackground>
  );
}
