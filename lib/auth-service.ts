import { sendPasswordResetEmail, signOut, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  ProfileValidationError,
  type UserProfile,
  type UserRole,
} from "@/lib/user-profile";

export interface AuthenticatedSession {
  user: User;
  profile: UserProfile;
}

export const SESSION_PROFILE_KEY = "dementia_verified_profile";
export const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

interface StoredSessionPayload {
  profile: UserProfile;
  expiresAt: number;
}

const PREDEFINED_ACCOUNTS: Record<
  string,
  { uid: string; password: string; name: string; role: UserRole }
> = {
  "admin@123.com": {
    uid: "local_admin_123",
    password: "admin123",
    name: "System Admin",
    role: "admin",
  },
  "caregiver@123.com": {
    uid: "local_caregiver_123",
    password: "caregiver123",
    name: "Caregiver",
    role: "caregiver",
  },
};

export function createLocalFirebaseUser(profile: UserProfile): User {
  return {
    uid: profile.uid,
    email: profile.email,
    displayName: profile.name,
    emailVerified: true,
    isAnonymous: false,
    phoneNumber: null,
    photoURL: null,
    providerId: "password",
    tenantId: null,
    refreshToken: "local-session-token",
    metadata: {},
    providerData: [],
    getIdToken: async () => "local-session-token",
    getIdTokenResult: async () => ({
      token: "local-session-token",
      expirationTime: "",
      authTime: "",
      issuedAtTime: "",
      signInProvider: "password",
      signInSecondFactor: null,
      claims: { role: profile.role },
    }),
    reload: async () => {},
    delete: async () => {},
    toJSON: () => ({
      uid: profile.uid,
      email: profile.email,
      displayName: profile.name,
    }),
  } as unknown as User;
}

export function saveVerifiedSessionProfile(profile: UserProfile | null): void {
  if (typeof window === "undefined") return;
  try {
    if (profile) {
      const payload: StoredSessionPayload = {
        profile,
        expiresAt: Date.now() + SESSION_TIMEOUT_MS,
      };
      window.localStorage.setItem(SESSION_PROFILE_KEY, JSON.stringify(payload));
    } else {
      window.localStorage.removeItem(SESSION_PROFILE_KEY);
      window.sessionStorage.removeItem(SESSION_PROFILE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadVerifiedSessionProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_PROFILE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredSessionPayload>;
    const profile = parsed?.profile;
    const expiresAt = parsed?.expiresAt;

    if (
      !profile ||
      typeof profile.uid !== "string" ||
      (profile.role !== "admin" && profile.role !== "caregiver") ||
      profile.active !== true ||
      typeof expiresAt !== "number"
    ) {
      window.localStorage.removeItem(SESSION_PROFILE_KEY);
      return null;
    }

    if (Date.now() >= expiresAt) {
      window.localStorage.removeItem(SESSION_PROFILE_KEY);
      return null;
    }

    return profile;
  } catch {
    return null;
  }
}

export function buildLocalSessionFromProfile(
  profile: UserProfile,
): AuthenticatedSession {
  return {
    user: createLocalFirebaseUser(profile),
    profile,
  };
}

export function normalizeLoginIdentifier(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return "";

  if (trimmed === "admin") return "admin@123.com";
  if (trimmed === "caregiver") return "caregiver@123.com";

  const atIndex = trimmed.indexOf("@");
  if (atIndex > 0) {
    const domainPart = trimmed.slice(atIndex + 1);
    if (domainPart && !domainPart.includes(".")) {
      return `${trimmed}.com`;
    }
  }

  return trimmed;
}

export function mapFirebaseAuthError(error: unknown): string {
  if (error instanceof ProfileValidationError) {
    return error.message;
  }

  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
      return "Incorrect ID/email or password. Please try again.";
    case "auth/user-not-found":
      return "No account was found with this ID or email address.";
    case "auth/invalid-email":
      return "Please enter a valid login ID (e.g., caregiver@123) or email address.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is disabled in Firebase Console.";
    case "auth/too-many-requests":
      return "Too many login attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network connection failed. Please check your internet connection.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return "Unable to sign in right now. Please verify your credentials and try again.";
  }
}

export async function signInAndVerify(
  identifier: string,
  password: string,
): Promise<AuthenticatedSession> {
  const normalizedEmail = normalizeLoginIdentifier(identifier);
  const predefined = PREDEFINED_ACCOUNTS[normalizedEmail];

  if (!predefined) {
    saveVerifiedSessionProfile(null);
    throw new Error("No account was found with this ID.");
  }

  if (predefined.password !== password) {
    saveVerifiedSessionProfile(null);
    throw new Error("Incorrect password for this account. Please try again.");
  }

  const profile: UserProfile = {
    uid: predefined.uid,
    name: predefined.name,
    email: normalizedEmail,
    role: predefined.role,
    active: true,
  };

  saveVerifiedSessionProfile(profile);
  const user = createLocalFirebaseUser(profile);
  return { user, profile };
}

export async function requestPasswordReset(identifier: string): Promise<void> {
  const normalizedEmail = normalizeLoginIdentifier(identifier);
  await sendPasswordResetEmail(auth, normalizedEmail);
}

export async function performSignOut(): Promise<void> {
  saveVerifiedSessionProfile(null);
  await signOut(auth).catch(() => {});
}
