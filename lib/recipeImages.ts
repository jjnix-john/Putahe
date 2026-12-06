import type { ImageSourcePropType } from "react-native";

const LOCAL_RECIPE_IMAGES: Record<string, ImageSourcePropType> = {
  "local://fil-adobo": require("../assets/recipes/fil-adobo.jpg"),
};

/**
 * Resolve a Recipe thumbnail string into a React Native Image source.
 * Supports bundled `local://` assets as well as remote HTTPS and `data:`/`file://` URIs.
 */
export function getRecipeImageSource(
  thumbnail?: string | null
): ImageSourcePropType | null {
  if (!thumbnail) return null;
  const trimmed = thumbnail.trim();
  if (!trimmed) return null;
  if (trimmed in LOCAL_RECIPE_IMAGES) {
    return LOCAL_RECIPE_IMAGES[trimmed];
  }
  return { uri: trimmed };
}
