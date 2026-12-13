import { ref, get, set, remove, type DataSnapshot } from "firebase/database";
import { db } from "@/lib/firebase";

export type UserRole = "admin" | "caregiver";

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

export class ProfileValidationError extends Error {
  code:
    | "profile-not-found"
    | "account-disabled"
    | "unauthorized-role"
    | "network-timeout";

  constructor(
    code:
      | "profile-not-found"
      | "account-disabled"
      | "unauthorized-role"
      | "network-timeout",
    message: string,
  ) {
    super(message);
    this.name = "ProfileValidationError";
    this.code = code;
  }
}

export function getDashboardPathForRole(role: UserRole): string {
  return role === "admin" ? "/admin/dashboard" : "/caregiver/dashboard";
}

function getWithTimeout(
  dbRef: ReturnType<typeof ref>,
  timeoutMs = 6000,
): Promise<DataSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new ProfileValidationError(
          "network-timeout",
          "Could not reach Firebase Realtime Database to verify your profile. Check your internet connection and database rules.",
        ),
      );
    }, timeoutMs);

    get(dbRef)
      .then((snapshot) => {
        clearTimeout(timer);
        resolve(snapshot);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function validateRawProfile(
  uid: string,
  raw: Record<string, unknown>,
  fallbackEmail?: string | null,
): UserProfile {
  const role = raw.role;

  if (role !== "admin" && role !== "caregiver") {
    throw new ProfileValidationError(
      "unauthorized-role",
      "Your account does not have an authorized role assigned. Access denied.",
    );
  }

  if (raw.active !== true) {
    throw new ProfileValidationError(
      "account-disabled",
      "Your account has been deactivated. Please contact an administrator.",
    );
  }

  return {
    uid,
    name:
      typeof raw.name === "string" && raw.name.trim().length > 0
        ? raw.name.trim()
        : role === "admin"
          ? "System Administrator"
          : "Caregiver",
    email:
      typeof raw.email === "string" && raw.email.trim().length > 0
        ? raw.email.trim().toLowerCase()
        : (fallbackEmail || "").trim().toLowerCase(),
    role,
    active: true,
  };
}

/**
 * Searches Dementia2k26/users for any existing records matching a normalized email.
 * Returns disabled records first so revoked accounts cannot bypass access control.
 */
export async function findUserProfilesByEmail(
  email: string,
): Promise<Array<{ uid: string; raw: Record<string, unknown> }>> {
  const target = email.trim().toLowerCase();
  if (!target) return [];

  try {
    const usersSnap = await getWithTimeout(ref(db, "Dementia2k26/users"), 6000);
    if (!usersSnap.exists()) return [];

    const allUsers = usersSnap.val() as Record<string, unknown>;
    const matches: Array<{ uid: string; raw: Record<string, unknown> }> = [];

    for (const [uid, val] of Object.entries(allUsers)) {
      if (!val || typeof val !== "object") continue;
      const record = val as Record<string, unknown>;
      const recordEmail =
        typeof record.email === "string"
          ? record.email.trim().toLowerCase()
          : "";
      if (recordEmail === target) {
        matches.push({ uid, raw: record });
      }
    }

    // Prioritize revoked records first so active=false is always respected
    matches.sort((a, b) => {
      const aActive = a.raw.active === true ? 1 : 0;
      const bActive = b.raw.active === true ? 1 : 0;
      return aActive - bActive;
    });

    return matches;
  } catch {
    return [];
  }
}

export async function fetchAndVerifyUserProfile(
  uid: string,
  fallbackEmail?: string | null,
): Promise<UserProfile> {
  const userRef = ref(db, `Dementia2k26/users/${uid}`);
  const snapshot = await getWithTimeout(userRef, 6000);

  if (snapshot.exists()) {
    const raw = snapshot.val() as Record<string, unknown>;
    return validateRawProfile(uid, raw, fallbackEmail);
  }

  // If UID is not found (e.g. pre-provisioned record or anonymous fallback UID),
  // match by email so existing roles and revocation states carry over cleanly.
  const normalizedEmail = (fallbackEmail || "").trim().toLowerCase();
  if (normalizedEmail) {
    const emailMatches = await findUserProfilesByEmail(normalizedEmail);
    if (emailMatches.length > 0) {
      const primary = emailMatches[0];
      const verified = validateRawProfile(uid, primary.raw, normalizedEmail);

      // Re-bind to the current Firebase Auth UID and remove duplicate email nodes
      await set(userRef, {
        name: verified.name,
        email: verified.email,
        role: verified.role,
        active: true,
        updatedAt: Date.now(),
      }).catch(() => {});

      for (const match of emailMatches) {
        if (match.uid !== uid) {
          await remove(ref(db, `Dementia2k26/users/${match.uid}`)).catch(
            () => {},
          );
        }
      }

      return verified;
    }
  }

  throw new ProfileValidationError(
    "profile-not-found",
    `Profile not found under Dementia2k26/users/${uid}. Please ask an administrator to configure your profile.`,
  );
}
