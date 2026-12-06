import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useRecipes } from "@/stores/RecipeContext";
import { useTheme } from "@/stores/ThemeContext";
import { RecipeCard } from "@/components/RecipeCard";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { Recipe } from "@/types/index";

export default function CookbookScreen() {
  const { savedRecipes, removeSavedRecipe } = useRecipes();
  const { colors, cardLayout } = useTheme();

  function handleSelectRecipe(recipe: Recipe) {
    router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } });
  }

  function handleConfirmRemove(recipe: Recipe) {
    Alert.alert(
      "Remove Recipe",
      `Remove "${recipe.title}" from your cookbook?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            removeSavedRecipe(recipe.id);
          },
        },
      ]
    );
  }

  return (
    <SystemBackground>
      <View style={{ flex: 1 }}>
        <View
          style={{
            backgroundColor: colors.surfaceTranslucent,
            borderBottomColor: colors.border,
            borderBottomWidth: 1,
            paddingHorizontal: 16,
            paddingVertical: 12,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text
              style={{
                color: colors.textPrimary,
                fontWeight: "700",
                fontSize: 16,
              }}
            >
              Saved Recipes
            </Text>
            <View
              style={{
                backgroundColor: colors.brandSoftBg,
                paddingHorizontal: 10,
                paddingVertical: 2,
                borderRadius: 999,
              }}
            >
              <Text
                style={{
                  color: colors.brand,
                  fontWeight: "700",
                  fontSize: 12,
                }}
              >
                {savedRecipes.length}
              </Text>
            </View>
          </View>
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: colors.brandSoftBg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="book-outline" size={16} color={colors.brand} />
          </View>
        </View>

        {savedRecipes.length === 0 ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 32,
            }}
          >
            <View
              style={{
                backgroundColor: colors.surfaceTranslucent,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: 24,
                padding: 24,
                alignItems: "center",
                width: "100%",
              }}
            >
              <CompanionReaction
                mood="curious"
                size={105}
                title="No saved recipes yet"
              />
              <Pressable
                onPress={() => router.push("/(tabs)")}
                style={{
                  marginTop: 20,
                  backgroundColor: colors.brand,
                  borderRadius: 999,
                  paddingHorizontal: 28,
                  paddingVertical: 12,
                }}
              >
                <Text
                  style={{
                    color: colors.brandTextOnBrand,
                    fontWeight: "700",
                    fontSize: 14,
                  }}
                >
                  Discover Dishes
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            key={cardLayout === "grid" ? "cookbook-grid" : "cookbook-list"}
            numColumns={cardLayout === "grid" ? 2 : 1}
            columnWrapperStyle={
              cardLayout === "grid" ? { gap: 12 } : undefined
            }
            data={savedRecipes}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <RecipeCard
                recipe={item}
                onPress={() => handleSelectRecipe(item)}
                isSaved
                onToggleSave={() => handleConfirmRemove(item)}
              />
            )}
          />
        )}
      </View>
    </SystemBackground>
  );
}
