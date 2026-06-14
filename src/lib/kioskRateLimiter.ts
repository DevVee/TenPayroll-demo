// ─── Kiosk brute-force rate limiter ──────────────────────────────────────────
// Tracks failed PIN/RFID attempts in memory (per browser tab).
// After MAX_FAILURES consecutive failures, the kiosk is locked for LOCKOUT_MS.
// Resets automatically when the lockout period expires or on any success.
//
// Usage:
//   const limiter = createKioskRateLimiter()
//   limiter.assertNotLocked()         // throws if locked
//   try {
//     await apiKioskPIN(pin)
//     limiter.onSuccess()
//   } catch {
//     limiter.onFailure()             // may throw LockoutError
//   }

export const MAX_FAILURES  = 5
export const LOCKOUT_MS    = 30_000  // 30 seconds

export class LockoutError extends Error {
  remainingMs: number
  constructor(remainingMs: number) {
    const secs = Math.ceil(remainingMs / 1000)
    super(`Too many failed attempts. Kiosk is locked for ${secs} second${secs !== 1 ? 's' : ''}.`)
    this.name        = 'LockoutError'
    this.remainingMs = remainingMs
  }
}

export interface KioskRateLimiter {
  /** Throws LockoutError if currently locked. Call before attempting login. */
  assertNotLocked(): void
  /** Call on every failed attempt. May throw LockoutError when threshold is hit. */
  onFailure(): void
  /** Call on successful login to reset the counter. */
  onSuccess(): void
  /** Current failure count (for UI display). */
  readonly failures: number
  /** Remaining lockout ms, or 0 if not locked. */
  readonly remainingLockoutMs: number
}

export function createKioskRateLimiter(): KioskRateLimiter {
  let failures   = 0
  let lockedUntil = 0   // epoch ms; 0 = not locked

  return {
    get failures() { return failures },

    get remainingLockoutMs() {
      const rem = lockedUntil - Date.now()
      return rem > 0 ? rem : 0
    },

    assertNotLocked() {
      const rem = lockedUntil - Date.now()
      if (rem > 0) throw new LockoutError(rem)
    },

    onSuccess() {
      failures    = 0
      lockedUntil = 0
    },

    onFailure() {
      failures++
      if (failures >= MAX_FAILURES) {
        lockedUntil = Date.now() + LOCKOUT_MS
        // Auto-reset the counter when the lockout expires so the next attempt
        // starts fresh (avoids permanent lock from accumulated stale failures).
        setTimeout(() => {
          failures    = 0
          lockedUntil = 0
        }, LOCKOUT_MS)
        throw new LockoutError(LOCKOUT_MS)
      }
    },
  }
}
