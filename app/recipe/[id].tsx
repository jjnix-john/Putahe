import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRecipes } from "@/stores/RecipeContext";
import { getRecipeImageSource } from "@/lib/recipeImages";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { Ingredient } from "@/types/index";

export default function RecipeDetailScreen() {
  const { id, missing } = useLocalSearchParams<{
    id: string;
    missing?: string;
  }>();
  const insets = useSafeAreaInsets();

  const {
    selectedRecipe,
    loading,
    error,
    loadRecipe,
    saveRecipe,
    removeSavedRecipe,
    isRecipeSaved,
  } = useRecipes();

  const [togglingSave, setTogglingSave] = useState(false);

  const missingIngredients = useMemo<string[]>(() => {
    if (!missing || typeof missing !== "string") return [];
    try {
      const parsed: unknown = JSON.parse(decodeURIComponent(missing));
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    } catch {
      try {
        const parsed: unknown = JSON.parse(missing);
        return Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === "string")
          : [];
      } catch {
        return [];
      }
    }
  }, [missing]);

  useEffect(() => {
    if (id) {
      loadRecipe(id);
    }
  }, [id, loadRecipe]);

  const isRecipeReady = Boolean(id && selectedRecipe && selectedRecipe.id === id);

  if (loading || (Boolean(id) && !error && !isRecipeReady)) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Loading…",
            headerShown: true,
            headerStyle: { backgroundColor: "#FFFFFF" },
            headerTintColor: "#504B3A",
            headerTitleStyle: { color: "#504B3A", fontWeight: "700" },
            headerShadowVisible: false,
          }}
        />
        <SystemBackground>
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#55903B" />
          </View>
        </SystemBackground>
      </>
    );
  }

  if (error || !isRecipeReady || !selectedRecipe) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Error",
            headerShown: true,
            headerStyle: { backgroundColor: "#FFFFFF" },
            headerTintColor: "#504B3A",
            headerTitleStyle: { color: "#504B3A", fontWeight: "700" },
            headerShadowVisible: false,
          }}
        />
        <SystemBackground>
          <View className="flex-1 items-center justify-center px-6">
            <View className="w-full bg-white/95 border border-[#DCE4D8] rounded-3xl p-6 items-center">
              <CompanionReaction
                mood="sad"
                size={115}
                title="Couldn't load recipe"
                subtitle={error ?? "Recipe not found."}
              />
              <Pressable
                className="mt-4 bg-malachite rounded-xl px-5 py-2.5 active:opacity-80"
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/(tabs)")
                }
              >
                <Text className="text-white font-bold">Go Back</Text>
              </Pressable>
            </View>
          </View>
        </SystemBackground>
      </>
    );
  }

  const recipe = selectedRecipe;
  const saved = isRecipeSaved(recipe.id);
  const steps = (recipe.instructions ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  async function handleToggleSave() {
    if (togglingSave) return;
    setTogglingSave(true);
    try {
      if (saved) {
        await removeSavedRecipe(recipe.id);
      } else {
        await saveRecipe(recipe);
      }
    } catch {
      Alert.alert("Error", "Could not update your Cookbook. Please try again.");
    } finally {
      setTogglingSave(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: recipe.title,
          headerBackTitle: "Back",
          headerShown: true,
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#504B3A",
          headerTitleStyle: { color: "#504B3A", fontWeight: "700" },
          headerShadowVisible: false,
        }}
      />
      <SystemBackground>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12) }}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero image */}
          {getRecipeImageSource(recipe.thumbnail) ? (
            <Image
              source={getRecipeImageSource(recipe.thumbnail)!}
              className="w-full h-60"
              resizeMode="cover"
            />
          ) : (
            <View className="w-full h-60 bg-[#EDF2EA] items-center justify-center">
              <Ionicons name="restaurant-outline" size={44} color="#646F58" />
            </View>
          )}

          <View className="mx-3 -mt-5 bg-white/95 border border-[#DCE4D8] rounded-3xl px-5 pt-5 pb-6">
          {/* Compact cooking metadata pill row instead of verbose helper card */}
          {missingIngredients.length > 0 && (
            <CompanionReaction
              mood="curious"
              size={52}
              compact
              title={`Missing ${missingIngredients.length} ${
                missingIngredients.length === 1 ? "ingredient" : "ingredients"
              }`}
            />
          )}

          {/* Title + meta */}
          <Text className="text-2xl font-bold text-khaki leading-tight">
            {recipe.title}
          </Text>

          <View className="flex-row flex-wrap items-center gap-2 mt-2.5">
            {recipe.category ? (
              <View className="bg-[#E4F4E1] rounded-full px-3 py-1">
                <Text className="text-[#55903B] text-xs font-bold">
                  {recipe.category}
                </Text>
              </View>
            ) : null}
            {recipe.area && recipe.area !== recipe.category ? (
              <View className="bg-[#F3FAF1] border border-[#C8DCBE] rounded-full px-3 py-1">
                <Text className="text-[#4F6347] text-xs font-semibold">
                  {recipe.area}
                </Text>
              </View>
            ) : null}
            {(recipe.prepTimeMinutes || recipe.cookTimeMinutes) && (
              <View className="flex-row items-center gap-1 bg-[#F3FAF1] border border-[#C8DCBE] rounded-full px-3 py-1">
                <Ionicons name="time-outline" size={12} color="#4F6347" />
                <Text className="text-[#4F6347] text-xs font-semibold">
                  {(recipe.prepTimeMinutes ?? 15) + (recipe.cookTimeMinutes ?? 25)} min
                </Text>
              </View>
            )}
            {recipe.difficulty ? (
              <View className="bg-[#F3FAF1] border border-[#C8DCBE] rounded-full px-3 py-1">
                <Text className="text-[#4F6347] text-xs font-semibold">
                  {recipe.difficulty}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Ingredients */}
          <Text className="text-lg font-bold text-khaki mt-6 mb-3">
            Ingredients
          </Text>
          {recipe.ingredients.map((ing: Ingredient, idx: number) => {
            const isMissing = missingIngredients.some(
              (m) => m.toLowerCase() === ing.name.toLowerCase()
            );
            return (
              <View
                key={idx}
                className={`flex-row items-start py-2 border-b border-[#F1F3EE] ${
                  isMissing ? "opacity-60" : ""
                }`}
              >
                <View
                  className={`w-2 h-2 rounded-full mt-1.5 mr-3 flex-shrink-0 ${
                    isMissing ? "bg-red-400" : "bg-malachite"
                  }`}
                />
                <Text className="flex-1 text-khaki text-sm">{ing.name}</Text>
                {ing.measure ? (
                  <Text className="text-olive-light text-sm ml-2">
                    {ing.measure}
                  </Text>
                ) : null}
                {isMissing && (
                  <Text className="text-red-500 text-xs ml-2 font-medium">
                    missing
                  </Text>
                )}
              </View>
            );
          })}

          {/* Instructions */}
          <Text className="text-lg font-bold text-khaki mt-6 mb-3">
            Instructions
          </Text>
          {steps.length === 0 ? (
            <Text className="text-olive-light text-sm mb-4">
              Step-by-step instructions are not available for this dish yet.
            </Text>
          ) : (
            steps.map((step, idx) => (
              <View key={idx} className="flex-row mb-4">
                <View className="w-6 h-6 rounded-full bg-olive items-center justify-center mr-3 mt-0.5 flex-shrink-0">
                  <Text className="text-white text-xs font-bold">
                    {idx + 1}
                  </Text>
                </View>
                <Text className="flex-1 text-khaki text-sm leading-relaxed">
                  {step}
                </Text>
              </View>
            ))
          )}

          {/* Save to Cookbook */}
          <Pressable
            onPress={handleToggleSave}
            disabled={togglingSave}
            className={`mt-4 rounded-xl py-3.5 flex-row items-center justify-center gap-x-2 ${
              saved
                ? "bg-mint border border-mist"
                : "bg-malachite active:opacity-80"
            }`}
          >
            <Ionicons
              name={saved ? "bookmark" : "bookmark-outline"}
              size={18}
              color={saved ? "#55903B" : "#FFFFFF"}
            />
            <Text className={`font-bold ${saved ? "text-forest" : "text-white"}`}>
              {saved ? "Saved in Cookbook (Tap to Remove)" : "Save to Cookbook"}
            </Text>
          </Pressable>
          </View>
        </ScrollView>
      </SystemBackground>
    </>
  );
}
