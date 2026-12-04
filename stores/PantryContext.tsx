import React, {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
} from "react";
import { getDb, saveCachedRecipesBatch } from "@/lib/database";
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
  const [state, dispatch] = useReducer(pantryReducer, initialState);
  const ingredientsRef = useRef<PantryIngredient[]>(state.ingredients);
  const pendingAddKeysRef = useRef<Set<string>>(new Set());
  const matchSeqRef = useRef(0);

  useEffect(() => {
    ingredientsRef.current = state.ingredients;
  }, [state.ingredients]);

  // Load persisted ingredients from SQLite on mount
  useEffect(() => {
    (async () => {
      try {
        const db = await getDb();
        const rows = await db.getAllAsync<PantryIngredientRow>(
          "SELECT * FROM pantry_ingredients ORDER BY added_at DESC"
        );
        const loaded = rows.map(rowToIngredient);
        ingredientsRef.current = loaded;
        dispatch({
          type: "SET_INGREDIENTS",
          ingredients: loaded,
        });
      } catch {
        // Non-fatal: start with empty pantry list
      }
    })();
  }, []);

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
    } finally {
      pendingAddKeysRef.current.delete(normalizedKey);
    }
  }

  async function removeIngredient(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync("DELETE FROM pantry_ingredients WHERE id = ?", [id]);
    ingredientsRef.current = ingredientsRef.current.filter((i) => i.id !== id);
    dispatch({ type: "REMOVE_INGREDIENT", id });
  }

  async function toggleIngredient(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      "UPDATE pantry_ingredients SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?",
      [id]
    );
    ingredientsRef.current = ingredientsRef.current.map((i) =>
      i.id === id ? { ...i, isActive: !i.isActive } : i
    );
    dispatch({ type: "TOGGLE_INGREDIENT", id });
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
