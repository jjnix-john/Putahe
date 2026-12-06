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
import { getFallbackAvatarId } from "@/lib/format";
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

function randomCompanionIconId(): string {
  const idx = Math.floor(Math.random() * 5) + 1;
  return `companion-${idx}`;
}

const initialState: AuthState = {
  session: null,
  user: null,
  companion: null,
  defaultCompanionIconId: randomCompanionIconId(),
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
        defaultCompanionIconId: action.session?.user?.id
          ? getFallbackAvatarId(action.session.user.id)
          : state.defaultCompanionIconId,
        isGuest: action.session ? false : state.isGuest,
        loading: false,
      };
    case "SET_COMPANION":
      return {
        ...state,
        companion: action.companion,
      };
    case "SET_DEFAULT_COMPANION_ICON":
      return {
        ...state,
        defaultCompanionIconId: action.iconId,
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

function getCompanionMetaKey(userId?: string | null): string {
  return userId ? `cooking_companion:${userId}` : "cooking_companion:guest";
}

async function loadLocalCompanion(
  userId?: string | null
): Promise<CookingCompanion | null> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [getCompanionMetaKey(userId)]
    );
    if (row?.value) {
      const parsed = JSON.parse(row.value) as CookingCompanion;
      if (parsed?.name?.trim() && parsed?.iconId) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function getOrCreateGuestDefaultIcon(): Promise<string> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      ["guest_default_companion_icon"]
    );
    if (row?.value) return row.value;
    const picked = randomCompanionIconId();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      ["guest_default_companion_icon", picked]
    );
    return picked;
  } catch {
    return randomCompanionIconId();
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  useEffect(() => {
    let mounted = true;

    const resolveCompanionForSession = async (
      session: AuthState["session"]
    ) => {
      if (!mounted) return;
      const uid = session?.user?.id ?? null;
      if (uid) {
        const metaComp = session?.user?.user_metadata?.cooking_companion as
          | CookingCompanion
          | undefined;
        if (metaComp?.name?.trim() && metaComp?.iconId) {
          dispatch({ type: "SET_COMPANION", companion: metaComp });
          return;
        }
        const userLocal = await loadLocalCompanion(uid);
        if (mounted) {
          dispatch({ type: "SET_COMPANION", companion: userLocal });
        }
      } else {
        const guestIcon = await getOrCreateGuestDefaultIcon();
        const guestLocal = await loadLocalCompanion(null);
        if (mounted) {
          dispatch({ type: "SET_DEFAULT_COMPANION_ICON", iconId: guestIcon });
          dispatch({ type: "SET_COMPANION", companion: guestLocal });
        }
      }
    };

    // Restore persisted session on mount
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      dispatch({ type: "SET_SESSION", session });
      void resolveCompanionForSession(session);
    });

    // Keep state in sync with Supabase auth changes
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        dispatch({ type: "SET_SESSION", session });
        void resolveCompanionForSession(session);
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

      const localComp = await loadLocalCompanion(data.user?.id);
      if (localComp?.name && localComp?.iconId) {
        dispatch({ type: "SET_COMPANION", companion: localComp });
        // Best-effort sync of pre-existing local companion to Supabase profile/metadata
        if (data.session?.user) {
          supabase.auth
            .updateUser({ data: { cooking_companion: localComp } })
            .catch(() => {});
          supabase
            .from("profiles")
            .update({
              display_name: localComp.name,
              avatar_url: localComp.iconId,
            })
            .eq("id", data.session.user.id)
            .then(() => {}, () => {});
        }
        return localComp;
      }

      // New user with no companion yet: clear any previous user's companion state
      dispatch({ type: "SET_COMPANION", companion: null });
      return null;
    } finally {
      dispatch({ type: "SET_LOADING", loading: false });
    }
  }

  async function signUp(
    email: string,
    password: string,
    username?: string
  ): Promise<{ hasSession: boolean }> {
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
        dispatch({ type: "SET_SESSION", session: data.session });
        const { error: profileErr } = await supabase
          .from("profiles")
          .update({ display_name: displayName })
          .eq("id", data.user.id);
        if (profileErr) {
          console.warn("Profile display_name sync skipped:", profileErr.code);
        }
      }
      return { hasSession: Boolean(data.session) };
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

    // Save locally scoped to the current user (or guest) so companions never bleed across accounts
    try {
      const db = await getDb();
      const metaKey = getCompanionMetaKey(state.session?.user?.id);
      await db.runAsync(
        "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
        [metaKey, JSON.stringify(trimmed)]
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
