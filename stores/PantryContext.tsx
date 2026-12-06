import React, {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
} from "react";
import { getDb, saveCachedRecipesBatch } from "@/lib/database";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAuth } from "@/stores/AuthContext";
import {
  deduplicateRecipes,
  getInitialRecipeCatalog,
  getRecipesForIngredients,
  recipeToRow,
  rowToRecipe,
} from "@/lib/mealdb";
import { matchRecipes } from "@/lib/matcher";
import type {
  CachedRecipeRow,
  PantryAction,
  PantryContextValue,
  PantryIngredient,
  PantryIngredientRow,
  PantryState,
  Recipe,
} from "@/types/index";

// ─── Row ↔ state conversion ───────────────────────────────────────────────────

function rowToIngredient(row: PantryIngredientRow): PantryIngredient {
  return {
    id: row.id,
    name: row.name,
    normalizedKey: row.normalized_key,
    quantity: row.quantity,
    unit: row.unit,
    isActive: row.is_active === 1,
    addedAt: row.added_at,
  };
}

// ─── Reducer ──────────────────────────────────────────────────────────────────

const initialState: PantryState = {
  ingredients: [],
  matchResults: null,
  loading: false,
  error: null,
};

function pantryReducer(state: PantryState, action: PantryAction): PantryState {
  switch (action.type) {
    case "SET_INGREDIENTS":
      return { ...state, ingredients: action.ingredients };
    case "ADD_INGREDIENT":
      return {
        ...state,
        ingredients: [action.ingredient, ...state.ingredients],
      };
    case "REMOVE_INGREDIENT":
      return {
        ...state,
        ingredients: state.ingredients.filter((i) => i.id !== action.id),
      };
    case "TOGGLE_INGREDIENT":
      return {
        ...state,
        ingredients: state.ingredients.map((i) =>
          i.id === action.id ? { ...i, isActive: !i.isActive } : i
        ),
      };
    case "SET_MATCH_RESULTS":
      return {
        ...state,
        matchResults: action.results,
        loading: false,
        error: null,
      };
    case "SET_LOADING":
      return { ...state, loading: action.loading };
    case "SET_ERROR":
      return { ...state, error: action.error, loading: false };
    default:
      return state;
  }
}

// ─── Context ──────────────────────────────────────────────────────────────────

const PantryContext = createContext<PantryContextValue | undefined>(undefined);

export function PantryProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, dispatch] = useReducer(pantryReducer, initialState);
  const ingredientsRef = useRef<PantryIngredient[]>(state.ingredients);
  const pendingAddKeysRef = useRef<Set<string>>(new Set());
  const matchSeqRef = useRef(0);

  useEffect(() => {
    ingredientsRef.current = state.ingredients;
  }, [state.ingredients]);

  // Re-hydrate & cloud-sync pantry whenever the authenticated user changes
  // (prevents cross-account leaks after signOut/deleteAccount and restores cloud pantry on signIn)
  useEffect(() => {
    let cancelled = false;

    // Clear stale match results immediately when auth state changes
    dispatch({ type: "SET_MATCH_RESULTS", results: null });

    (async () => {
      let localIngredients: PantryIngredient[] = [];
      try {
        const db = await getDb();
        const rows = await db.getAllAsync<PantryIngredientRow>(
          "SELECT * FROM pantry_ingredients ORDER BY added_at DESC"
        );
        localIngredients = rows.map(rowToIngredient);
      } catch {
        // Non-fatal: start with empty pantry list
      }

      if (cancelled) return;
      ingredientsRef.current = localIngredients;
      dispatch({
        type: "SET_INGREDIENTS",
        ingredients: localIngredients,
      });

      if (!userId || !isSupabaseConfigured) return;

      try {
        const { data, error } = await supabase
          .from("user_pantry_ingredients")
          .select("id, name, normalized_key, quantity, unit, is_active, added_at")
          .eq("user_id", userId)
          .order("added_at", { ascending: false });

        if (cancelled) return;
        if (error) {
          if (error.code !== "42P01" && error.code !== "PGRST205") {
            console.warn("Could not sync pantry:", error.code);
          }
          return;
        }

        const remoteItems: PantryIngredient[] = (
          (data ?? []) as {
            id: string;
            name: string;
            normalized_key: string;
            quantity: string | null;
            unit: string | null;
            is_active: boolean;
            added_at: number;
          }[]
        ).map((r) => ({
          id: r.id,
          name: r.name,
          normalizedKey: r.normalized_key,
          quantity: r.quantity,
          unit: r.unit,
          isActive: Boolean(r.is_active),
          addedAt: Number(r.added_at),
        }));

        const mergedByKey = new Map<string, PantryIngredient>();
        for (const item of remoteItems) {
          mergedByKey.set(item.normalizedKey, item);
        }

        const localOnly: PantryIngredient[] = [];
        for (const item of localIngredients) {
          if (!mergedByKey.has(item.normalizedKey)) {
            mergedByKey.set(item.normalizedKey, item);
            localOnly.push(item);
          }
        }

        const merged = [...mergedByKey.values()].sort(
          (a, b) => b.addedAt - a.addedAt
        );
        if (cancelled) return;

        // Mirror remote pantry items into local SQLite for offline access
        try {
          const db = await getDb();
          for (const item of merged) {
            await db.runAsync(
              `INSERT OR REPLACE INTO pantry_ingredients
               (id, name, normalized_key, quantity, unit, is_active, added_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                item.id,
                item.name,
                item.normalizedKey,
                item.quantity,
                item.unit,
                item.isActive ? 1 : 0,
                item.addedAt,
              ]
            );
          }
        } catch {
          // non-fatal local mirror
        }

        // Push any local-only guest items up to Supabase
        if (localOnly.length > 0) {
          await supabase
            .from("user_pantry_ingredients")
            .upsert(
              localOnly.map((item) => ({
                user_id: userId,
                id: item.id,
                name: item.name,
                normalized_key: item.normalizedKey,
                quantity: item.quantity,
                unit: item.unit,
                is_active: item.isActive,
                added_at: item.addedAt,
              })),
              { onConflict: "user_id,id" }
            )
            .then(() => {}, () => {});
        }

        if (!cancelled) {
          ingredientsRef.current = merged;
          dispatch({ type: "SET_INGREDIENTS", ingredients: merged });
        }
      } catch {
        // Non-fatal if offline
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  async function addIngredient(
    name: string,
    quantity?: string,
    unit?: string
  ): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) return;
    const normalizedKey = trimmed.toLowerCase();

    // Prevent concurrent duplicate inserts for the same ingredient key
    if (pendingAddKeysRef.current.has(normalizedKey)) return;

    // Avoid duplicate ingredient names using latest ref state
    const existing = ingredientsRef.current.find(
      (i) => i.name.toLowerCase() === normalizedKey
    );
    if (existing) {
      if (!existing.isActive) {
        await toggleIngredient(existing.id);
      }
      return;
    }

    pendingAddKeysRef.current.add(normalizedKey);
    try {
      const db = await getDb();
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const now = Date.now();
      const newIngredient: PantryIngredient = {
        id,
        name: trimmed,
        normalizedKey,
        quantity: quantity ?? null,
        unit: unit ?? null,
        isActive: true,
        addedAt: now,
      };

      await db.runAsync(
        `INSERT INTO pantry_ingredients (id, name, normalized_key, quantity, unit, is_active, added_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [id, trimmed, normalizedKey, quantity ?? null, unit ?? null, now]
      );

      ingredientsRef.current = [newIngredient, ...ingredientsRef.current];
      dispatch({
        type: "ADD_INGREDIENT",
        ingredient: newIngredient,
      });

      if (userId && isSupabaseConfigured) {
        supabase
          .from("user_pantry_ingredients")
          .upsert(
            {
              user_id: userId,
              id,
              name: trimmed,
              normalized_key: normalizedKey,
              quantity: quantity ?? null,
              unit: unit ?? null,
              is_active: true,
              added_at: now,
            },
            { onConflict: "user_id,id" }
          )
          .then(() => {}, () => {});
      }
    } finally {
      pendingAddKeysRef.current.delete(normalizedKey);
    }
  }

  async function removeIngredient(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync("DELETE FROM pantry_ingredients WHERE id = ?", [id]);
    ingredientsRef.current = ingredientsRef.current.filter((i) => i.id !== id);
    dispatch({ type: "REMOVE_INGREDIENT", id });

    if (userId && isSupabaseConfigured) {
      supabase
        .from("user_pantry_ingredients")
        .delete()
        .eq("user_id", userId)
        .eq("id", id)
        .then(() => {}, () => {});
    }
  }

  async function toggleIngredient(id: string): Promise<void> {
    const target = ingredientsRef.current.find((i) => i.id === id);
    const nextActive = target ? !target.isActive : true;
    const db = await getDb();
    await db.runAsync(
      "UPDATE pantry_ingredients SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?",
      [id]
    );
    ingredientsRef.current = ingredientsRef.current.map((i) =>
      i.id === id ? { ...i, isActive: !i.isActive } : i
    );
    dispatch({ type: "TOGGLE_INGREDIENT", id });

    if (userId && isSupabaseConfigured) {
      supabase
        .from("user_pantry_ingredients")
        .update({ is_active: nextActive })
        .eq("user_id", userId)
        .eq("id", id)
        .then(() => {}, () => {});
    }
  }

  /**
   * Fast, targeted ingredient matching:
   * 1. Queries Forkify v2 & TheMealDB directly by the user's active pantry ingredient names
   * 2. Combines with any already-cached recipes in SQLite + DummyJSON catalog
   * 3. Runs fuzzy ingredient matching and caches all matched recipes
   */
  async function findMatches(): Promise<void> {
    const seq = ++matchSeqRef.current;
    const currentIngredients = ingredientsRef.current;
    const activeItems = currentIngredients.filter((i) => i.isActive);
    if (activeItems.length === 0) {
      dispatch({
        type: "SET_MATCH_RESULTS",
        results: { ready: [], almost: [] },
      });
      return;
    }

    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const db = await getDb();

      // 1. Read any already-cached recipes from SQLite immediately
      const cachedRows = await db.getAllAsync<CachedRecipeRow>(
        "SELECT * FROM cached_recipes WHERE title LIKE ?",
        ["%%"]
      );
      const cachedRecipes = cachedRows.map(rowToRecipe);

      // 2. Query recipes matching up to 3 active ingredients with capped concurrency
      const topIngredientNames = activeItems.slice(0, 3).map((i) => i.name);
      const [targetedRecipes, baseCatalog] = await Promise.all([
        getRecipesForIngredients(topIngredientNames),
        cachedRecipes.length >= 30
          ? Promise.resolve([] as Recipe[])
          : getInitialRecipeCatalog().catch(() => [] as Recipe[]),
      ]);

      if (seq !== matchSeqRef.current) return;

      // Batch-cache newly fetched complete recipes in a single SQLite transaction
      const completeRows = targetedRecipes
        .filter((r) => Boolean(r.instructions && r.instructions.trim()))
        .map(recipeToRow);
      await saveCachedRecipesBatch(completeRows);

      if (seq !== matchSeqRef.current) return;

      const pool = deduplicateRecipes([
        ...targetedRecipes,
        ...cachedRecipes,
        ...baseCatalog,
      ]);

      const results = matchRecipes(ingredientsRef.current, pool);
      dispatch({ type: "SET_MATCH_RESULTS", results });
    } catch (e: unknown) {
      if (seq === matchSeqRef.current) {
        dispatch({
          type: "SET_ERROR",
          error: e instanceof Error ? e.message : "Matching failed.",
        });
      }
    }
  }

  const value: PantryContextValue = {
    ...state,
    addIngredient,
    removeIngredient,
    toggleIngredient,
    findMatches,
  };

  return (
    <PantryContext.Provider value={value}>{children}</PantryContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function usePantry(): PantryContextValue {
  const ctx = useContext(PantryContext);
  if (!ctx) {
    throw new Error("usePantry must be used inside <PantryProvider>");
  }
  return ctx;
}
