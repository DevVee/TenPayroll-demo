// ─── Electron Kiosk — MainScreen ─────────────────────────────────────────────
// Full-screen KIOSK.png display.
// • Blurred copy of the same image fills the letterbox bars on each side.
// • Real image is centred at its natural aspect ratio (never cropped).
// • Dark gradient at the bottom carries clock + PIN dots + status text.
// • On-screen keypad remains as a click/touch fallback.
// • No framer-motion, no Tailwind animate-* classes.

import { useState, useEffect } from 'react'
import { CalendarX } from 'lucide-react'
import type { PinMode } from '../App'

function pad(n: number) { return String(n).padStart(2, '0') }
function useClock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const h = now.getHours(); const h12 = h % 12 || 12; const ampm = h >= 12 ? 'PM' : 'AM'
  return {
    time: `${h12}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${ampm}`,
    date: now.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
  }
}

const PIN_LENGTH = 6

interface Props {
  pinDigits:   string
  pinMode:     PinMode
  isHoliday:   boolean
  holidayInfo: { name: string; type: string } | null
  onKeypadPress: (key: string) => void
  onClear:     () => void
}

// Keypad layout (row-major): 1-9, blank, 0, ⌫
const KEYPAD = ['1','2','3','4','5','6','7','8','9','','0','⌫']

export function MainScreen({
  pinDigits, pinMode, isHoliday, holidayInfo,
  onKeypadPress, onClear,
}: Props) {
  const { time: timeStr, date: dateStr } = useClock()

  const hint =
    pinMode === 'processing' ? 'Verifying…'
    : pinDigits.length > 0  ? ''
    : 'Tap your RFID card  ·  or type your PIN'

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', userSelect: 'none', background: '#000' }}>

      {/* ══ Background image — full screen cover ═════════════════════════ */}
      <img
        src="/KIOSK.png"
        alt=""
        style={{
          position: 'absolute', inset: 0,
          width: '100%', height: '100%',
          objectFit: 'cover',
        }}
      />

      {/* ══ Holiday dimmer ════════════════════════════════════════════════ */}
      {isHoliday && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.65)' }} />
      )}

      {/* ══ Bottom gradient overlay ═══════════════════════════════════════ */}
      <div
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0,
          background: 'linear-gradient(to top, rgba(0,0,0,0.94) 0%, rgba(0,0,0,0.78) 38%, transparent 100%)',
          padding: '72px 48px 28px',
        }}
      >
        {/* Holiday banner */}
        {isHoliday && holidayInfo && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center', marginBottom: 18 }}>
            <CalendarX style={{ width: 16, height: 16, color: '#FBBF24', flexShrink: 0 }} />
            <p style={{ fontSize: 13, fontWeight: 700, color: '#FBBF24' }}>
              {holidayInfo.name} — Check-in suspended today
            </p>
          </div>
        )}

        {/* Three-column bar: brand | PIN dots | clock */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>

          {/* Left: logo + name */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <img
              src="/TenPayroll.png" alt=""
              style={{ width: 30, height: 30, objectFit: 'contain', borderRadius: 6, opacity: 0.9 }}
              onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            />
            <div>
              <p style={{ fontSize: 13, fontWeight: 800, color: '#fff', lineHeight: 1.1, letterSpacing: '-0.02em' }}>
                TenPayroll
              </p>
              <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 1, fontWeight: 500 }}>
                Attendance Kiosk
              </p>
            </div>
          </div>

          {/* Center: PIN dots + hint */}
          {!isHoliday && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                {Array.from({ length: PIN_LENGTH }, (_, i) => (
                  <div
                    key={i}
                    style={{
                      width: 14, height: 14, borderRadius: '50%',
                      background: i < pinDigits.length ? '#fff' : 'transparent',
                      border: `2px solid ${i < pinDigits.length ? '#fff' : 'rgba(255,255,255,0.32)'}`,
                    }}
                  />
                ))}
              </div>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', fontWeight: 500, minHeight: '1.2rem', textAlign: 'center' }}>
                {hint}
              </p>
              {pinDigits.length > 0 && pinMode !== 'processing' && (
                <button
                  onClick={onClear}
                  style={{
                    marginTop: 2, fontSize: 11, color: 'rgba(255,255,255,0.3)',
                    background: 'none', border: 'none', cursor: 'pointer', padding: '3px 10px',
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          )}

          {/* Right: clock */}
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <Clock />
          </div>
        </div>

        {/* ── On-screen keypad (mouse/touch fallback) ─────────────────────── */}
        {!isHoliday && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 60px)', gap: 8 }}>
              {KEYPAD.map((key, idx) => {
                if (key === '') return <div key={idx} />
                const isBack = key === '⌫'
                return (
                  <button
                    key={key + idx}
                    onClick={() => onKeypadPress(key)}
                    disabled={pinMode === 'processing'}
                    style={{
                      width: 60, height: 52, borderRadius: 10,
                      background: isBack ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.09)',
                      border: '1px solid rgba(255,255,255,0.10)',
                      color: '#fff', fontSize: 17, fontWeight: 600,
                      cursor: pinMode === 'processing' ? 'default' : 'pointer',
                      opacity: pinMode === 'processing' ? 0.3 : 1,
                    }}
                  >
                    {key}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* ══ Processing spinner ════════════════════════════════════════════ */}
      {pinMode === 'processing' && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            width: 52, height: 52, borderRadius: '50%',
            border: '3px solid rgba(255,255,255,0.12)',
            borderTopColor: '#fff',
            animation: 'spin 0.8s linear infinite',
          }} />
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
