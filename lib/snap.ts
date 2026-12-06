import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { supabase } from "@/lib/supabase";
import {
  enforceRateLimit,
  fetchWithTimeout,
  toSafeErrorMessage,
  validateImageUpload,
} from "@/lib/security";
import type { PantryScanResult, SnapResult } from "@/types/index";

// ─── Image compression ────────────────────────────────────────────────────────

/**
 * Resize and compress an image URI for AI vision upload (<= 800px JPEG) AND
 * generate a lightweight thumbnail (<= 360px JPEG, ~12-25 KB) for SQLite/cloud cookbook storage.
 */
export async function compressImage(uri: string): Promise<{
  uri: string;
  base64: string;
  thumbnailBase64: string;
}> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: 800 });
  const rendered = await context.renderAsync();
  let mainUri: string;
  let mainBase64: string;
  try {
    const result = await rendered.saveAsync({
      compress: 0.6,
      format: SaveFormat.JPEG,
      base64: true,
    });

    if (!result.base64) {
      throw new Error("Could not prepare image for analysis.");
    }

    validateImageUpload(result.base64, "image/jpeg");
    mainUri = result.uri;
    mainBase64 = result.base64;
  } finally {
    rendered.release();
    context.release();
  }

  // Generate a compact thumbnail so saved snapped dishes don't bloat SQLite/JSONB storage
  let thumbnailBase64 = mainBase64;
  const thumbCtx = ImageManipulator.manipulate(mainUri);
  thumbCtx.resize({ width: 360 });
  const thumbRendered = await thumbCtx.renderAsync();
  try {
    const thumbResult = await thumbRendered.saveAsync({
      compress: 0.45,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (thumbResult.base64) {
      thumbnailBase64 = thumbResult.base64;
    }
  } catch {
    // Fallback to mainBase64 if thumbnail compression fails
  } finally {
    thumbRendered.release();
    thumbCtx.release();
  }

  return { uri: mainUri, base64: mainBase64, thumbnailBase64 };
}

// ─── Edge Function call ───────────────────────────────────────────────────────

async function callVisionEdgeFunction<T>(
  base64: string,
  mode: "dish" | "pantry",
  rateKey: string
): Promise<T> {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || supabaseUrl.includes("placeholder.supabase.co")) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }

  enforceRateLimit(rateKey, 8, 60_000);
  validateImageUpload(base64, "image/jpeg");

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new Error("AUTH_REQUIRED");
  }

  const edgeFunctionUrl = `${supabaseUrl}/functions/v1/identify-dish`;

  let response: Response;
  try {
    response = await fetchWithTimeout(
      edgeFunctionUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(supabaseAnonKey ? { apikey: supabaseAnonKey } : {}),
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ base64, mimeType: "image/jpeg", mode }),
      },
      32_000
    );
  } catch (err) {
    throw new Error(
      toSafeErrorMessage(
        err,
        "Image analysis timed out. Please check your connection and try again."
      )
    );
  }

  if (!response.ok) {
    if (response.status === 404 || response.status === 503) {
      throw new Error("SNAP_SERVICE_UNAVAILABLE");
    }
    if (response.status === 401) {
      throw new Error("AUTH_REQUIRED");
    }
    if (response.status === 429) {
      throw new Error(
        "Too many scans in a short time. Please wait a minute and try again."
      );
    }
    if (response.status === 413 || response.status === 415) {
      throw new Error(
        "Unsupported or oversized image file. Please use a JPEG or PNG photo under 1.5 MB."
      );
    }
    let serverMsg = "";
    try {
      const errJson = (await response.json()) as { error?: unknown };
      if (typeof errJson.error === "string") serverMsg = errJson.error;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(
      serverMsg ||
        "Unable to analyze the image right now. Please try again in a moment."
    );
  }

  return (await response.json()) as T;
}

/**
 * Send a base64-encoded image to the Supabase Edge Function for dish identification.
 */
export async function identifyDish(base64: string): Promise<SnapResult> {
  return callVisionEdgeFunction<SnapResult>(
    base64,
    "dish",
    "snap_identify_dish"
  );
}

/**
 * Send a base64-encoded fridge/grocery photo to the Supabase Edge Function
 * to detect visible cooking ingredients for Pantry auto-recording.
 */
export async function scanPantryIngredients(
  base64: string
): Promise<PantryScanResult> {
  return callVisionEdgeFunction<PantryScanResult>(
    base64,
    "pantry",
    "pantry_scan_ingredients"
  );
}
