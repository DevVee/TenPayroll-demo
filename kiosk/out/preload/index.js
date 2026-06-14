"use strict";
const electron = require("electron");
const kioskAPI = {
  // Check in/out via PIN
  pinCheckin: (pin) => electron.ipcRenderer.invoke("kiosk:pin-checkin", pin),
  // Check in/out via RFID
  rfidCheckin: (rfid) => electron.ipcRenderer.invoke("kiosk:rfid-checkin", rfid),
  // Get recent check-ins for idle screen
  recentCheckins: () => electron.ipcRenderer.invoke("kiosk:recent-checkins"),
  // Get sync status
  syncStatus: () => electron.ipcRenderer.invoke("kiosk:sync-status"),
  // Get today's holiday (null if not a holiday)
  todayHoliday: () => electron.ipcRenderer.invoke("kiosk:today-holiday"),
  // Refresh employee + shift + holiday caches from Supabase
  refreshEmployees: () => electron.ipcRenderer.invoke("kiosk:refresh-employees"),
  // Force an immediate sync cycle
  forceSync: () => electron.ipcRenderer.invoke("kiosk:force-sync"),
  // Exit kiosk mode (admin escape)
  exit: () => electron.ipcRenderer.invoke("kiosk:exit"),
  // Listen for RFID scan events pushed from main process
  onRfidScan: (cb) => {
    electron.ipcRenderer.on("rfid:scan", (_event, rfid) => cb(rfid));
    return () => electron.ipcRenderer.removeAllListeners("rfid:scan");
  }
};
electron.contextBridge.exposeInMainWorld("kiosk", kioskAPI);
