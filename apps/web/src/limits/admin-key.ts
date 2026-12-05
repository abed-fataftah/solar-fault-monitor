// The one edge module that keeps the admin key (spec 0014, AC-12). Every
// storage call sits in try/catch: when storage throws, the screen keeps the
// key for this visit only.

export const ADMIN_KEY_STORAGE_KEY = 'solar.admin.key'

/** The saved key, or null when there is none or storage throws. */
export const readAdminKey = (): string | null => {
  try {
    const value = localStorage.getItem(ADMIN_KEY_STORAGE_KEY)
    return value === null || value === '' ? null : value
  } catch {
    return null
  }
}

/** Saves the key; a full or blocked storage is ignored. */
export const saveAdminKey = (key: string): void => {
  try {
    localStorage.setItem(ADMIN_KEY_STORAGE_KEY, key)
  } catch {
    // Kept in memory for this visit by the screen.
  }
}

export const forgetAdminKey = (): void => {
  try {
    localStorage.removeItem(ADMIN_KEY_STORAGE_KEY)
  } catch {
    // Nothing stored that we can reach.
  }
}
