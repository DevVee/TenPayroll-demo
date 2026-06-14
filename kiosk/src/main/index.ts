import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import bcrypt from 'bcryptjs'
import {
  initDB,
  getRecentCheckins,
  getOrCreateDeviceId,
  getEmployeeCache,
  getEmployeeCacheAge,
  upsertAttendance,
  getTodayHoliday,
  checkPinAllowed,
  recordPinFailure,
  resetPinAttempts,
  getPendingCount,
  getFailedCount,
} from './db'
import { SyncEngine } from './sync/engine'

let mainWindow: BrowserWindow | null = null
let syncEngine: SyncEngine | null    = null

// ─── Kiosk cache auto-refresh TTL ────────────────────────────────────────────
const CACHE_TTL_MS = 4 * 60 * 60 * 1000   // 4 hours

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    fullscreen: true,
    kiosk: true,
    frame: false,
    resizable: false,
    autoHideMenuBar: true,
    title: 'TenPayroll Kiosk',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
    },
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url); return { action: 'deny' }
  })
}

// ─── Global crash guard — logs any unhandled rejection instead of silently dying
process.on('unhandledRejection', (reason) => {
  console.error('[Kiosk] UNHANDLED REJECTION:', reason)
})
process.on('uncaughtException', (err) => {
  console.error('[Kiosk] UNCAUGHT EXCEPTION:', err)
})

app.whenReady().then(async () => {
  try {
    electronApp.setAppUserModelId('app.tenpayroll.kiosk')

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    // Init SQLite and ensure device identity
    initDB()
    const deviceId = getOrCreateDeviceId()
    console.log(`[Kiosk] Device ID: ${deviceId}`)

    // Start sync engine
    syncEngine = new SyncEngine()
    syncEngine.start()

    // Auto-refresh employee + shift + holiday cache if stale or empty
    _autoRefreshCacheIfStale().catch(err =>
      console.warn('[Kiosk] Initial cache refresh skipped:', String(err))
    )

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  } catch (err) {
    console.error('[Kiosk] STARTUP ERROR — app will show error window:', err)
    // Create a minimal window to show the error rather than silently closing
    const errWin = new BrowserWindow({ width: 800, height: 400, kiosk: false })
    errWin.loadURL(`data:text/html,<pre style="padding:24px;font-size:14px;color:red">
      TenPayroll Kiosk failed to start:\n\n${String(err)}
    </pre>`)
  }
})

app.on('window-all-closed', () => {
  syncEngine?.stop()
  if (process.platform !== 'darwin') app.quit()
})

// ─── Auto-refresh helper ──────────────────────────────────────────────────────
async function _autoRefreshCacheIfStale(): Promise<void> {
  const cachedAt = getEmployeeCacheAge()
  if (cachedAt) {
    const ageMs = Date.now() - new Date(cachedAt).getTime()
    if (ageMs < CACHE_TTL_MS) {
      console.log(`[Kiosk] Employee cache is fresh (${Math.round(ageMs / 60_000)} min old) — skip refresh`)
      return
    }
  }
  console.log('[Kiosk] Employee cache is stale or empty — refreshing from Supabase…')
  await syncEngine?.refreshAllCaches()
}

// ─── IPC: PIN check-in ────────────────────────────────────────────────────────
ipcMain.handle('kiosk:pin-checkin', async (_, pin: string) => {
  try {
    // 1. Rate limiting check
    const attempt = checkPinAllowed()
    if (!attempt.allowed) {
      return {
        success: false,
        error:   `Too many failed attempts. Please wait ${attempt.remainingSeconds} seconds.`,
      }
    }

    // 2. Holiday check
    const holiday = getTodayHoliday()
    if (holiday) {
      return {
        success: false,
        error:   `Today is a holiday: ${holiday.name}. Attendance kiosk is disabled.`,
      }
    }

    // 3. Employee lookup — PIN is bcrypt-hashed in DB; use bcryptjs for offline comparison
    const employees = getEmployeeCache()
    const employee  = employees.find(e =>
      e.pin_code != null &&
      e.status === 'active' &&
      bcrypt.compareSync(pin, e.pin_code)
    )
    if (!employee) {
      // Record the failure for rate limiting
      recordPinFailure()
      return { success: false, error: 'Unknown PIN. Please contact HR.' }
    }

    // 4. Success — reset failure counter
    resetPinAttempts()

    const today = new Date().toISOString().split('T')[0]
    const now   = new Date().toISOString()

    const record = upsertAttendance({
      employee_id:  employee.id,
      employee_no:  employee.employee_no,
      full_name:    employee.full_name,
      department:   employee.department,
      shift_id:     employee.shift_id,
      date:         today,
      now,
    })

    syncEngine?.nudge()

    return {
      success:  true,
      type:     record.type,
      employee: { fullName: employee.full_name, department: employee.department, position: employee.position },
      message:  `${employee.full_name} — ${record.type === 'time-in' ? 'Time In' : 'Time Out'} recorded`,
    }
  } catch (err: unknown) {
    return { success: false, error: String(err) }
  }
})

// ─── IPC: RFID check-in ───────────────────────────────────────────────────────
ipcMain.handle('kiosk:rfid-checkin', async (_, rfid: string) => {
  try {
    // 1. Holiday check
    const holiday = getTodayHoliday()
    if (holiday) {
      return {
        success: false,
        error:   `Today is a holiday: ${holiday.name}. Attendance kiosk is disabled.`,
      }
    }

    // 2. Employee lookup by RFID tag
    const employees = getEmployeeCache()
    const employee  = employees.find(e => e.rfid_tag === rfid && e.status === 'active')
    if (!employee) return { success: false, error: 'Card not recognized. Please contact HR.' }

    const today = new Date().toISOString().split('T')[0]
    const now   = new Date().toISOString()

    const record = upsertAttendance({
      employee_id: employee.id,
      employee_no: employee.employee_no,
      full_name:   employee.full_name,
      department:  employee.department,
      shift_id:    employee.shift_id,
      date:        today,
      now,
    })

    syncEngine?.nudge()

    return {
      success:  true,
      type:     record.type,
      employee: { fullName: employee.full_name, department: employee.department, position: employee.position },
      message:  `${employee.full_name} — ${record.type === 'time-in' ? 'Time In' : 'Time Out'} recorded`,
    }
  } catch (err: unknown) {
    return { success: false, error: String(err) }
  }
})

// ─── IPC: Recent check-ins ────────────────────────────────────────────────────
ipcMain.handle('kiosk:recent-checkins', () => getRecentCheckins(10))

// ─── IPC: Sync status ─────────────────────────────────────────────────────────
ipcMain.handle('kiosk:sync-status', () => {
  const base = syncEngine?.getStatus() ?? { online: false, pending: 0, state: 'unknown', lastSync: null, lastError: null }
  return {
    ...base,
    pending: getPendingCount(),
    failed:  getFailedCount(),
  }
})

// ─── IPC: Today's holiday ─────────────────────────────────────────────────────
ipcMain.handle('kiosk:today-holiday', () => getTodayHoliday())

// ─── IPC: Refresh employee + shift + holiday caches ───────────────────────────
ipcMain.handle('kiosk:refresh-employees', async () => {
  try {
    await syncEngine?.refreshAllCaches()
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: String(err) }
  }
})

// ─── IPC: Force sync now ──────────────────────────────────────────────────────
ipcMain.handle('kiosk:force-sync', async () => {
  try {
    syncEngine?.nudge()
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: String(err) }
  }
})

// ─── IPC: Admin exit kiosk mode (Ctrl+Alt+Q) ─────────────────────────────────
ipcMain.handle('kiosk:exit', () => {
  mainWindow?.setKiosk(false)
  mainWindow?.setFullScreen(false)
  mainWindow?.restore()
})
