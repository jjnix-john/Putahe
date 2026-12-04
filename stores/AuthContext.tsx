import React, {
  createContext,
  useContext,
  useEffect,
  useReducer,
} from "react";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { clearAllLocalUserData, getDb } from "@/lib/database";
import { emitForumUnreadCount } from "@/lib/forum";
import {
  enforceRateLimit,
  fetchWithTimeout,
  sanitizeUserText,
  toSafeErrorMessage,
} from "@/lib/security";
import type {
  AuthAction,
  AuthContextValue,
  AuthState,
  CookingCompanion,
} from "@/types/index";

// ─── Reducer ─────────────────────────────────────────────────────────────────

const initialState: AuthState = {
  session: null,
  user: null,
  companion: null,
  isGuest: false,
  loading: true,
};

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "SET_SESSION":
      return {
        ...state,
        session: action.session,
        user: action.session?.user ?? null,
        isGuest: action.session ? false : state.isGuest,
        loading: false,
      };
    case "SET_COMPANION":
      return {
        ...state,
        companion: action.companion,
      };
    case "SET_GUEST":
      return {
        ...state,
        isGuest: action.isGuest,
      };
    case "SET_LOADING":
      return { ...state, loading: action.loading };
    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function loadLocalCompanion(): Promise<CookingCompanion | null> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      ["cooking_companion"]
    );
    if (row?.value) {
      return JSON.parse(row.value) as CookingCompanion;
    }
  } catch {
    // ignore
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  useEffect(() => {
    let mounted = true;
    let resolvedRemoteCompanion = false;

    // Load any locally saved companion immediately unless remote metadata wins first
    loadLocalCompanion().then((localComp) => {
      if (mounted && localComp && !resolvedRemoteCompanion) {
        dispatch({ type: "SET_COMPANION", companion: localComp });
      }
    });

    // Restore persisted session on mount
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      dispatch({ type: "SET_SESSION", session });
      const metaComp = session?.user?.user_metadata?.cooking_companion as
        | CookingCompanion
        | undefined;
      if (metaComp?.name && metaComp?.iconId) {
        resolvedRemoteCompanion = true;
        dispatch({ type: "SET_COMPANION", companion: metaComp });
      }
    });

    // Keep state in sync with Supabase auth changes
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        dispatch({ type: "SET_SESSION", session });
        const metaComp = session?.user?.user_metadata?.cooking_companion as
          | CookingCompanion
          | undefined;
        if (metaComp?.name && metaComp?.iconId) {
          resolvedRemoteCompanion = true;
          dispatch({ type: "SET_COMPANION", companion: metaComp });
        }
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(
    emailInput: string,
    password: string
  ): Promise<CookingCompanion | null> {
    enforceRateLimit("auth_sign_in", 5, 60_000);
    const email = sanitizeUserText(emailInput, 120).toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("Please enter a valid email address.");
    }

    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        throw new Error(toSafeErrorMessage(error, "Invalid email or password."));
      }

      dispatch({ type: "SET_SESSION", session: data.session });
      const metaComp = data.user?.user_metadata?.cooking_companion as
        | CookingCompanion
        | undefined;
      if (metaComp?.name && metaComp?.iconId) {
        dispatch({ type: "SET_COMPANION", companion: metaComp });
        return metaComp;
      }

      const localComp = await loadLocalCompanion();
      if (localComp?.name && localComp?.iconId) {
        dispatch({ type: "SET_COMPANION", companion: localComp });
        return localComp;
      }

      return null;
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  async function signUp(
    email: string,
    password: string,
    username?: string
  ): Promise<void> {
    enforceRateLimit("auth_sign_up", 3, 60_000);
    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const cleanEmail = sanitizeUserText(email, 120).toLowerCase();
      const displayName =
        sanitizeUserText(username ?? "", 40) || cleanEmail.split("@")[0];
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: Linking.createURL("/(auth)/sign-in"),
          data: {
            display_name: displayName,
            username: displayName,
          },
        },
      });
      if (error) {
        throw new Error(
          toSafeErrorMessage(
            error,
            "Could not create account. Please try again."
          )
        );
      }
      if (data.session && data.user && displayName) {
        const { error: profileErr } = await supabase
          .from("profiles")
          .update({ display_name: displayName })
          .eq("id", data.user.id);
        if (profileErr) {
          console.warn("Profile display_name sync skipped:", profileErr.code);
        }
      }
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  async function signOut(): Promise<void> {
    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw new Error(toSafeErrorMessage(error, "Could not sign out."));
      }

      // Wipe local user-scoped state so nothing leaks to the next account on this device
      try {
        await clearAllLocalUserData();
      } catch {
        // best-effort local cleanup
      }
      emitForumUnreadCount(0);
      dispatch({ type: "SET_GUEST", isGuest: false });
      dispatch({ type: "SET_COMPANION", companion: null });
      dispatch({ type: "SET_SESSION", session: null });
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  async function deleteAccount(): Promise<void> {
    enforceRateLimit("auth_delete_account", 2, 60_000);
    dispatch({ type: "SET_LOADING", loading: true });
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Please sign in again before deleting your account.");
      }

      const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

      let deletedOnServer = false;

      // 1. Primary path: Admin API Edge Function (`delete-account`)
      if (supabaseUrl && !supabaseUrl.includes("placeholder.supabase.co")) {
        const res = await fetchWithTimeout(
          `${supabaseUrl}/functions/v1/delete-account`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
              ...(supabaseAnonKey ? { apikey: supabaseAnonKey } : {}),
            },
          },
          15_000
        );

        if (res.ok) {
          deletedOnServer = true;
        } else if (res.status !== 404) {
          // Fail closed: do NOT sign out or claim deletion succeeded
          throw new Error(
            "Account deletion failed on the server. Please try again later."
          );
        }
      }

      // 2. Fallback only when the Edge Function is not yet deployed (404): SECURITY DEFINER RPC
      if (!deletedOnServer) {
        const { error: rpcErr } = await supabase.rpc("delete_own_account");
        if (rpcErr) {
          // Fail closed — never pretend deletion succeeded if the account still exists
          throw new Error(
            "Account deletion could not be completed. Please try again later."
          );
        }
      }

      // 3. Only after confirmed server deletion, wipe all local user data & sign out
      try {
        await clearAllLocalUserData();
      } catch {
        // best-effort local cleanup
      }
      emitForumUnreadCount(0);

      await supabase.auth.signOut().catch(() => {});
      dispatch({ type: "SET_GUEST", isGuest: false });
      dispatch({ type: "SET_COMPANION", companion: null });
      dispatch({ type: "SET_SESSION", session: null });
    } catch (err) {
      throw new Error(
        toSafeErrorMessage(err, "Could not complete account deletion.")
      );
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  async function saveCompanion(companion: CookingCompanion): Promise<void> {
    const trimmed: CookingCompanion = {
      name: companion.name.trim(),
      iconId: companion.iconId,
    };

    // Save locally in SQLite / in-memory db_meta so it always works
    try {
      const db = await getDb();
      await db.runAsync(
        "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
        ["cooking_companion", JSON.stringify(trimmed)]
      );
    } catch (e) {
      console.warn("Failed to persist companion locally:", e);
    }

    // Also sync to Supabase user metadata & profile if signed in
    if (state.session?.user) {
      try {
        const { error: metaErr } = await supabase.auth.updateUser({
          data: { cooking_companion: trimmed },
        });
        if (metaErr) {
          console.warn("Failed to sync companion metadata:", metaErr.message);
        }
        const { error: profileErr } = await supabase
          .from("profiles")
          .update({
            display_name: trimmed.name,
            avatar_url: trimmed.iconId,
          })
          .eq("id", state.session.user.id);
        if (profileErr) {
          console.warn("Failed to sync profile companion:", profileErr.code);
        }
      } catch {
        // Non-fatal if offline or placeholder Supabase URL
      }
    }

    dispatch({ type: "SET_COMPANION", companion: trimmed });
  }

  function continueAsGuest(): void {
    dispatch({ type: "SET_GUEST", isGuest: true });
  }

  const value: AuthContextValue = {
    ...state,
    signIn,
    signUp,
    signOut,
    deleteAccount,
    saveCompanion,
    continueAsGuest,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
