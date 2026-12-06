import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchRecipes, normalizeIngredientName } from "../lib/matcher.ts";
import type { PantryIngredient, Recipe } from "../types/index.ts";

function makePantry(names: string[], inactive: string[] = []): PantryIngredient[] {
  const now = Date.now();
  return [
    ...names.map((name, i) => ({
      id: `p-${i}`,
      name,
      normalizedKey: name.toLowerCase(),
      quantity: null,
      unit: null,
      isActive: true,
      addedAt: now - i,
    })),
    ...inactive.map((name, i) => ({
      id: `pi-${i}`,
      name,
      normalizedKey: name.toLowerCase(),
      quantity: null,
      unit: null,
      isActive: false,
      addedAt: now - 100 - i,
    })),
  ];
}

function makeRecipe(
  id: string,
  title: string,
  ingredients: string[]
): Recipe {
  return {
    id,
    title,
    category: "Filipino",
    area: "Filipino",
    instructions: "Cook well.",
    thumbnail: "https://example.com/img.jpg",
    ingredients: ingredients.map((name) => ({ name, measure: "1 cup" })),
    source: "Test",
  };
}

describe("normalizeIngredientName", () => {
  it("strips quantities, units, descriptors, and parentheticals", () => {
    assert.equal(
      normalizeIngredientName("2 cups freshly chopped tomatoes (diced)"),
      "tomato"
    );
    assert.equal(
      normalizeIngredientName("1 tbsp minced garlic"),
      "garlic"
    );
  });

  it("preserves singular nouns naturally ending in s", () => {
    assert.equal(normalizeIngredientName("fresh asparagus"), "asparagus");
    assert.equal(normalizeIngredientName("lemongrass"), "lemongrass");
    assert.equal(normalizeIngredientName("couscous"), "couscous");
  });

  it("singularizes regular and -ies/-oes plurals", () => {
    assert.equal(normalizeIngredientName("berries"), "berry");
    assert.equal(normalizeIngredientName("potatoes"), "potato");
    assert.equal(normalizeIngredientName("onions"), "onion");
  });
});

describe("matchRecipes", () => {
  it("returns empty results when pantry has no active items", () => {
    const recipes = [makeRecipe("1", "Adobo", ["chicken", "soy sauce"])];
    const res = matchRecipes(makePantry([], ["chicken", "soy sauce"]), recipes);
    assert.deepEqual(res, { ready: [], almost: [] });
  });

  it("classifies fully covered recipes as ready while ignoring kitchen staples", () => {
    const recipes = [
      makeRecipe("adobo", "Chicken Adobo", [
        "chicken",
        "soy sauce",
        "garlic",
        "salt",
        "black pepper",
        "water",
        "cooking oil",
      ]),
      makeRecipe("sinigang", "Pork Sinigang", ["pork", "tamarind", "garlic"]),
    ];

    const res = matchRecipes(
      makePantry(["chicken", "soy sauce", "garlic"]),
      recipes
    );

    assert.equal(res.ready.length, 1);
    assert.equal(res.ready[0].recipe.id, "adobo");
    assert.equal(res.almost.length, 1);
    assert.equal(res.almost[0].recipe.id, "sinigang");
    assert.deepEqual(res.almost[0].missing, ["pork", "tamarind"]);
  });

  it("avoids substring false positives like egg matching eggplant", () => {
    const recipes = [
      makeRecipe("tortang", "Eggplant Salad", ["eggplant", "tomato"]),
    ];
    const res = matchRecipes(makePantry(["egg"]), recipes);
    assert.equal(res.ready.length, 0);
    assert.equal(res.almost.length, 0);
  });
});
