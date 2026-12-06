import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
} from "react";
import {
  getInitialRecipeCatalog,
  getMealById,
  getMealsByCategory,
  recipeToRow,
  rowToRecipe,
  searchMeals,
} from "@/lib/mealdb";
import { getDb, saveCachedRecipesBatch } from "@/lib/database";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAuth } from "@/stores/AuthContext";
import type {
  CachedRecipeRow,
  Recipe,
  RecipeAction,
  RecipeContextValue,
  RecipeState,
} from "@/types/index";

const DEFAULT_CATEGORIES = [
  "All",
  "Filipino",
  "Chicken",
  "Beef",
  "Seafood",
  "Pasta",
  "Vegetarian",
  "Pork",
  "Dessert",
];

// ─── Reducer ──────────────────────────────────────────────────────────────────

const initialState: RecipeState = {
  results: [],
  catalog: [],
  categories: DEFAULT_CATEGORIES,
  selectedCategory: "All",
  selectedRecipe: null,
  savedRecipes: [],
  loading: false,
  catalogLoading: true,
  error: null,
};

function recipeReducer(state: RecipeState, action: RecipeAction): RecipeState {
  switch (action.type) {
    case "SEARCH":
      return { ...state, results: action.results, loading: false, error: null };
    case "SET_CATALOG":
      return {
        ...state,
        catalog: action.catalog,
        categories: action.categories,
        catalogLoading: false,
        error: null,
      };
    case "SET_CATEGORY":
      return { ...state, selectedCategory: action.category };
    case "SELECT_RECIPE":
      return {
        ...state,
        selectedRecipe: action.recipe,
        loading: false,
        error: null,
      };
    case "SET_SAVED":
      return { ...state, savedRecipes: action.recipes };
    case "SET_LOADING":
      return { ...state, loading: action.loading };
    case "SET_CATALOG_LOADING":
      return { ...state, catalogLoading: action.loading };
    case "SET_ERROR":
      return {
        ...state,
        error: action.error,
        loading: false,
        catalogLoading: false,
      };
    case "CLEAR_RESULTS":
      return { ...state, results: [], error: null };
    default:
      return state;
  }
}

// ─── Context ──────────────────────────────────────────────────────────────────

const RecipeContext = createContext<RecipeContextValue | undefined>(undefined);

export function RecipeProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, dispatch] = useReducer(recipeReducer, initialState);
  const loadRecipeSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const catalogRef = useRef(state.catalog);
  const resultsRef = useRef(state.results);
  const savedRecipesRef = useRef(state.savedRecipes);
  const categoriesRef = useRef(state.categories);

  useEffect(() => {
    catalogRef.current = state.catalog;
    resultsRef.current = state.results;
    savedRecipesRef.current = state.savedRecipes;
    categoriesRef.current = state.categories;
  }, [state.catalog, state.results, state.savedRecipes, state.categories]);

  const loadCatalog = useCallback(async (force = false) => {
    dispatch({ type: "SET_CATALOG_LOADING", loading: true });
    try {
      // Cache-first hydrate on non-forced boot when fresh complete recipes already exist
      if (!force) {
        try {
          const db = await getDb();
          const cachedRows = await db.getAllAsync<CachedRecipeRow>(
            "SELECT * FROM cached_recipes WHERE title LIKE ?",
            ["%%"]
          );
          const freshCutoff = Date.now() - 6 * 60 * 60 * 1000;
          const freshRecipes = cachedRows
            .filter(
              (r) =>
                r.cached_at >= freshCutoff &&
                Boolean(r.instructions && r.instructions.trim())
            )
            .map(rowToRecipe);
          if (freshRecipes.length >= 20) {
            const dynamicCats = new Set<string>(DEFAULT_CATEGORIES);
            for (const r of freshRecipes) {
              if (r.category) dynamicCats.add(r.category);
            }
            dispatch({
              type: "SET_CATALOG",
              catalog: freshRecipes,
              categories: [...dynamicCats].slice(0, 12),
            });
            return;
          }
        } catch {
          // Fall through to network fetch
        }
      }

      const recipes = await getInitialRecipeCatalog();
      // Only cache complete recipes (with instructions) in a single batched transaction
      const completeRows = recipes
        .filter((r) => Boolean(r.instructions && r.instructions.trim()))
        .slice(0, 80)
        .map(recipeToRow);
      await saveCachedRecipesBatch(completeRows);

      const dynamicCats = new Set<string>(DEFAULT_CATEGORIES);
      for (const r of recipes) {
        if (r.category) dynamicCats.add(r.category);
      }

      dispatch({
        type: "SET_CATALOG",
        catalog: recipes,
        categories: [...dynamicCats].slice(0, 12),
      });
    } catch (e: unknown) {
      dispatch({
        type: "SET_ERROR",
        error: e instanceof Error ? e.message : "Failed to load recipe catalog.",
      });
    }
  }, []);

  // Load initial recipe catalog once on mount
  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Re-hydrate & cloud-sync saved recipes whenever the authenticated user changes
  // (prevents cross-account leaks after signOut/deleteAccount and restores cloud cookbook on signIn)
  useEffect(() => {
    let cancelled = false;

    (async () => {
      let localRecipes: Recipe[] = [];
      try {
        const db = await getDb();
        const rows = await db.getAllAsync<CachedRecipeRow>(
          "SELECT * FROM saved_recipes ORDER BY cached_at DESC"
        );
        localRecipes = rows.map(rowToRecipe);
      } catch {
        // Non-fatal: start with empty saved recipes list
      }

      if (cancelled) return;
      savedRecipesRef.current = localRecipes;
      dispatch({ type: "SET_SAVED", recipes: localRecipes });

      if (!userId || !isSupabaseConfigured) return;

      try {
        const { data, error } = await supabase
          .from("user_saved_recipes")
          .select("recipe_id, recipe_data, saved_at")
          .eq("user_id", userId)
          .order("saved_at", { ascending: false });

        if (cancelled) return;
        if (error) {
          if (error.code !== "42P01" && error.code !== "PGRST205") {
            console.warn("Could not sync saved recipes:", error.code);
          }
          return;
        }

        const remoteRows = (data ?? []) as {
          recipe_id: string;
          recipe_data: Recipe;
          saved_at: number;
        }[];
        const mergedMap = new Map<string, Recipe>();
        const remoteIds = new Set<string>();

        for (const r of remoteRows) {
          if (r.recipe_data && r.recipe_data.id) {
            mergedMap.set(r.recipe_data.id, r.recipe_data);
            remoteIds.add(r.recipe_data.id);
          }
        }

        const localOnly: Recipe[] = [];
        for (const local of localRecipes) {
          if (!mergedMap.has(local.id)) {
            mergedMap.set(local.id, local);
            localOnly.push(local);
          }
        }

        const merged = [...mergedMap.values()];
        if (cancelled) return;

        // Persist remote recipes locally for offline access
        try {
          const db = await getDb();
          for (const rec of merged) {
            const row = recipeToRow(rec);
            await db.runAsync(
              `INSERT OR REPLACE INTO saved_recipes
               (id, title, category, area, instructions, thumbnail, ingredients, source, cached_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                row.id,
                row.title,
                row.category,
                row.area,
                row.instructions,
                row.thumbnail,
                row.ingredients,
                row.source,
                row.cached_at,
              ]
            );
          }
        } catch {
          // non-fatal local mirror
        }

        // Push any local-only guest saves up to the newly signed-in account
        if (localOnly.length > 0) {
          await supabase
            .from("user_saved_recipes")
            .upsert(
              localOnly.map((rec) => ({
                user_id: userId,
                recipe_id: rec.id,
                recipe_data: rec,
                saved_at: Date.now(),
              })),
              { onConflict: "user_id,recipe_id" }
            )
            .then(() => {}, () => {});
        }

        if (!cancelled) {
          savedRecipesRef.current = merged;
          dispatch({ type: "SET_SAVED", recipes: merged });
        }
      } catch {
        // Non-fatal if offline
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const selectCategory = useCallback(
    async (category: string): Promise<void> => {
      dispatch({ type: "SET_CATEGORY", category });
      if (category === "All") return;

      // Check if we already have enough items for this category in catalog
      const matchingInCatalog = catalogRef.current.filter(
        (r) =>
          r.category.toLowerCase() === category.toLowerCase() ||
          r.area.toLowerCase() === category.toLowerCase() ||
          (r.tags ?? []).some((t) => t.toLowerCase() === category.toLowerCase())
      );

      if (matchingInCatalog.length >= 6) return;

      try {
        const extra = await getMealsByCategory(category);
        if (extra.length > 0) {
          const map = new Map<string, Recipe>();
          for (const r of [...catalogRef.current, ...extra]) {
            map.set(r.id, r);
          }
          dispatch({
            type: "SET_CATALOG",
            catalog: [...map.values()],
            categories: categoriesRef.current,
          });
        }
      } catch {
        // non-fatal
      }
    },
    []
  );

  const search = useCallback(async (query: string): Promise<void> => {
    const seq = ++searchSeqRef.current;
    if (!query.trim()) {
      dispatch({ type: "CLEAR_RESULTS" });
      return;
    }
    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const recipes = await searchMeals(query);
      if (seq !== searchSeqRef.current) return;
      const completeRows = recipes
        .filter((r) => Boolean(r.instructions && r.instructions.trim()))
        .map(recipeToRow);
      await saveCachedRecipesBatch(completeRows);
      if (seq !== searchSeqRef.current) return;
      dispatch({ type: "SEARCH", results: recipes });
    } catch (e: unknown) {
      if (seq !== searchSeqRef.current) return;
      dispatch({
        type: "SET_ERROR",
        error: e instanceof Error ? e.message : "Search failed.",
      });
    }
  }, []);

  const loadRecipe = useCallback(async (id: string): Promise<void> => {
    const seq = ++loadRecipeSeqRef.current;
    if (!id || !id.trim()) {
      dispatch({ type: "SET_ERROR", error: "Recipe not found." });
      return;
    }
    dispatch({ type: "SET_LOADING", loading: true });
    try {
      // Check in-memory lists first for complete recipes (must have instructions)
      const inCatalog =
        catalogRef.current.find((r) => r.id === id) ??
        resultsRef.current.find((r) => r.id === id) ??
        savedRecipesRef.current.find((r) => r.id === id);
      if (inCatalog && inCatalog.instructions && inCatalog.instructions.trim()) {
        if (seq === loadRecipeSeqRef.current) {
          dispatch({ type: "SELECT_RECIPE", recipe: inCatalog });
        }
        return;
      }

      const db = await getDb();
      const saved = await db.getFirstAsync<CachedRecipeRow>(
        "SELECT * FROM saved_recipes WHERE id = ?",
        [id]
      );
      if (saved && saved.instructions && saved.instructions.trim()) {
        if (seq === loadRecipeSeqRef.current) {
          dispatch({ type: "SELECT_RECIPE", recipe: rowToRecipe(saved) });
        }
        return;
      }

      const cached = await db.getFirstAsync<CachedRecipeRow>(
        "SELECT * FROM cached_recipes WHERE id = ?",
        [id]
      );

      if (cached && cached.instructions && cached.instructions.trim()) {
        if (seq === loadRecipeSeqRef.current) {
          dispatch({ type: "SELECT_RECIPE", recipe: rowToRecipe(cached) });
        }
        return;
      }

      const recipe = await getMealById(id);
      if (seq !== loadRecipeSeqRef.current) return;
      if (!recipe) {
        dispatch({ type: "SET_ERROR", error: "Recipe not found." });
        return;
      }
      const row = recipeToRow(recipe);
      if (row.instructions && row.instructions.trim()) {
        await db.runAsync(
          `INSERT OR REPLACE INTO cached_recipes
           (id, title, category, area, instructions, thumbnail, ingredients, source, cached_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row.id,
            row.title,
            row.category,
            row.area,
            row.instructions,
            row.thumbnail,
            row.ingredients,
            row.source,
            row.cached_at,
          ]
        );
      }
      if (seq === loadRecipeSeqRef.current) {
        dispatch({ type: "SELECT_RECIPE", recipe });
      }
    } catch (e: unknown) {
      if (seq === loadRecipeSeqRef.current) {
        dispatch({
          type: "SET_ERROR",
          error: e instanceof Error ? e.message : "Failed to load recipe.",
        });
      }
    }
  }, []);

  async function saveRecipe(recipe: Recipe): Promise<void> {
    const db = await getDb();
    const row = recipeToRow(recipe);
    await db.runAsync(
      `INSERT OR REPLACE INTO saved_recipes
       (id, title, category, area, instructions, thumbnail, ingredients, source, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.title,
        row.category,
        row.area,
        row.instructions,
        row.thumbnail,
        row.ingredients,
        row.source,
        row.cached_at,
      ]
    );
    if (row.instructions && row.instructions.trim()) {
      await db.runAsync(
        `INSERT OR REPLACE INTO cached_recipes
         (id, title, category, area, instructions, thumbnail, ingredients, source, cached_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.title,
          row.category,
          row.area,
          row.instructions,
          row.thumbnail,
          row.ingredients,
          row.source,
          row.cached_at,
        ]
      );
    }
    const updated = [
      recipe,
      ...savedRecipesRef.current.filter((r) => r.id !== recipe.id),
    ];
    savedRecipesRef.current = updated;
    dispatch({ type: "SET_SAVED", recipes: updated });

    // Best-effort cloud sync when signed in
    if (userId && isSupabaseConfigured) {
      supabase
        .from("user_saved_recipes")
        .upsert(
          {
            user_id: userId,
            recipe_id: recipe.id,
            recipe_data: recipe,
            saved_at: Date.now(),
          },
          { onConflict: "user_id,recipe_id" }
        )
        .then(() => {}, () => {});
    }
  }

  async function removeSavedRecipe(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync("DELETE FROM saved_recipes WHERE id = ?", [id]);
    const updated = savedRecipesRef.current.filter((r) => r.id !== id);
    savedRecipesRef.current = updated;
    dispatch({
      type: "SET_SAVED",
      recipes: updated,
    });

    // Best-effort cloud sync when signed in
    if (userId && isSupabaseConfigured) {
      supabase
        .from("user_saved_recipes")
        .delete()
        .eq("user_id", userId)
        .eq("recipe_id", id)
        .then(() => {}, () => {});
    }
  }

  function isRecipeSaved(id: string): boolean {
    return state.savedRecipes.some((r) => r.id === id);
  }

  const clearResults = useCallback((): void => {
    dispatch({ type: "CLEAR_RESULTS" });
  }, []);

  const value: RecipeContextValue = {
    ...state,
    search,
    loadCatalog,
    selectCategory,
    loadRecipe,
    saveRecipe,
    removeSavedRecipe,
    isRecipeSaved,
    clearResults,
  };

  return (
    <RecipeContext.Provider value={value}>{children}</RecipeContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useRecipes(): RecipeContextValue {
  const ctx = useContext(RecipeContext);
  if (!ctx) {
    throw new Error("useRecipes must be used inside <RecipeProvider>");
  }
  return ctx;
}
