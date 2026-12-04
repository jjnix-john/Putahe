// Supabase Edge Function — delete-account
// Runtime: Deno (deployed via `npx supabase functions deploy delete-account`)
// Permanently deletes the authenticated user's profile/forum records and auth.users account
// using the Supabase Admin API (fails closed if any step errors).

function getCorsHeaders(req: Request): {
  headers: Record<string, string>;
  originAllowed: boolean;
} {
  const origin = req.headers.get("origin");
  const base: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };

  if (!origin) {
    return { headers: base, originAllowed: true };
  }

  const configured = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const isLocalDev =
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:");

  if (configured.includes(origin) || isLocalDev) {
    return {
      headers: { ...base, "Access-Control-Allow-Origin": origin },
      originAllowed: true,
    };
  }

  return { headers: base, originAllowed: false };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const { headers: corsHeaders, originAllowed } = getCorsHeaders(req);

  if (!originAllowed) {
    return jsonResponse({ error: "Origin not allowed." }, 403, corsHeaders);
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: "Account deletion service is not configured." },
      503,
      corsHeaders
    );
  }

  // 1. Verify caller JWT via Supabase Auth
  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentication required." }, 401, corsHeaders);
  }
  const token = authHeader.slice(7).trim();
  if (!token || token === supabaseAnonKey) {
    return jsonResponse({ error: "Authentication required." }, 401, corsHeaders);
  }

  let userId: string | null = null;
  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
    });
    if (!userRes.ok) {
      await userRes.body?.cancel();
      return jsonResponse(
        { error: "Invalid or expired session. Please sign in again." },
        401,
        corsHeaders
      );
    }
    const userData = (await userRes.json()) as { id?: unknown };
    if (typeof userData.id === "string" && userData.id.length > 0) {
      userId = userData.id;
    }
  } catch {
    return jsonResponse(
      { error: "Could not verify your session. Please try again." },
      502,
      corsHeaders
    );
  }

  if (!userId) {
    return jsonResponse({ error: "Authentication required." }, 401, corsHeaders);
  }

  // 2. Delete profile row (cascades forum_posts, forum_replies, forum_likes, forum_notifications, forum_reports)
  try {
    const profileRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!profileRes.ok) {
      await profileRes.body?.cancel();
      return jsonResponse(
        { error: "Could not remove account data. Please try again." },
        500,
        corsHeaders
      );
    }
    await profileRes.body?.cancel();

    // 3. Permanently delete auth.users record via Supabase Admin API
    const adminRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!adminRes.ok) {
      await adminRes.body?.cancel();
      return jsonResponse(
        { error: "Could not permanently delete account. Please try again." },
        500,
        corsHeaders
      );
    }
    await adminRes.body?.cancel();

    return jsonResponse({ deleted: true }, 200, corsHeaders);
  } catch {
    return jsonResponse(
      { error: "Account deletion failed. Please try again later." },
      500,
      corsHeaders
    );
  }
});
