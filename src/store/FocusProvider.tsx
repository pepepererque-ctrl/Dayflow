import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useToast } from '@/components/ui/Toast'
import { formatDuration, todayISO } from '@/lib/date'
import { uid } from '@/lib/id'
import { loadPrefs, showNotice } from '@/lib/notify'
import { useT } from '@/i18n/I18nProvider'
import { useApp } from './AppStore'

/**
 * El temporizador de enfoque vive aquí, no en la pantalla de Enfoque: así sigue contando
 * (y avisa al terminar) aunque cambies de apartado, y sobrevive a recargar la página.
 */

export type FocusStatus = 'idle' | 'running' | 'paused' | 'complete'

/** A qué se dedica la sesión; cadena vacía = sin vincular. */
export interface FocusLinks {
  taskId: string
  examId: string
  subjectId: string
}

interface FocusValue {
  status: FocusStatus
  /** Duración elegida, en minutos. */
  minutes: number
  /** Lo que queda, en milisegundos. */
  remaining: number
  links: FocusLinks
  setMinutes: (minutes: number) => void
  setLinks: (patch: Partial<FocusLinks>) => void
  start: () => void
  pause: () => void
  resume: () => void
  /** Termina antes de tiempo guardando lo ya estudiado. */
  stop: () => void
  reset: () => void
  /** Cierra la sesión terminada (y ofrece marcar hecha la tarea). */
  acknowledge: () => void
}

const FocusContext = createContext<FocusValue | null>(null)

const STORAGE_KEY = 'dayflow.focus.v1'
/** Un temporizador que acabó hace más de esto, mientras la app estaba cerrada, ya no cuenta como estudio. */
const STALE_MS = 30 * 60_000
const NO_LINKS: FocusLinks = { taskId: '', examId: '', subjectId: '' }

/** Short, gentle two-tone chime built with WebAudio so no asset is needed. */
function playChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const now = ctx.currentTime
    ;[880, 1174.7].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, now + i * 0.18)
      gain.gain.linearRampToValueAtTime(0.18, now + i * 0.18 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.5)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now + i * 0.18)
      osc.stop(now + i * 0.18 + 0.55)
    })
    window.setTimeout(() => ctx.close(), 1500)
  } catch {
    // Audio is a nicety; never let it break the timer.
  }
}

export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/* --------------------------- persistencia local ---------------------------- */

interface Stored {
  status: 'running' | 'paused'
  minutes: number
  /** Hora de fin (ms), si está en marcha. */
  deadline: number
  /** Lo que quedaba (ms), si está en pausa. */
  remaining: number
  startedAt: string
  links: FocusLinks
}

function readStored(): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Stored> | null
    if (!raw || (raw.status !== 'running' && raw.status !== 'paused')) return null
    if (typeof raw.minutes !== 'number' || raw.minutes < 1 || raw.minutes > 480) return null
    const str = (v: unknown) => (typeof v === 'string' ? v : '')
    return {
      status: raw.status,
      minutes: raw.minutes,
      deadline: typeof raw.deadline === 'number' ? raw.deadline : 0,
      remaining: typeof raw.remaining === 'number' ? raw.remaining : raw.minutes * 60_000,
      startedAt: str(raw.startedAt) || new Date().toISOString(),
      links: { taskId: str(raw.links?.taskId), examId: str(raw.links?.examId), subjectId: str(raw.links?.subjectId) },
    }
  } catch {
    return null
  }
}

function writeStored(value: Stored | null): void {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* sin almacenamiento el temporizador sigue, pero no sobrevive a recargar */
  }
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const { state, dispatch } = useApp()
  const { toast } = useToast()
  const t = useT()

  // Lo guardado de una sesión anterior, leído una sola vez al arrancar.
  const restored = useRef<{ stored: Stored | null; expired: boolean } | null>(null)
  if (restored.current === null) {
    const stored = readStored()
    restored.current = { stored, expired: Boolean(stored && stored.status === 'running' && stored.deadline <= Date.now()) }
  }
  const { stored, expired } = restored.current
  // Terminó mientras la app estaba cerrada: si fue hace poco, cuenta; si no, se descarta.
  const finishedWhileAway = expired && stored !== null && Date.now() - stored.deadline <= STALE_MS
  const usable = stored !== null && (!expired || finishedWhileAway)

  const presetMinutes = state.settings.focusPresets[0] ?? 25
  const [minutes, setMinutesState] = useState(usable && stored ? stored.minutes : presetMinutes)
  const [status, setStatus] = useState<FocusStatus>(
    usable && stored ? (finishedWhileAway ? 'complete' : stored.status) : 'idle',
  )
  const [remaining, setRemaining] = useState(
    usable && stored
      ? finishedWhileAway
        ? 0
        : stored.status === 'running'
          ? Math.max(0, stored.deadline - Date.now())
          : stored.remaining
      : presetMinutes * 60_000,
  )
  const [links, setLinksState] = useState<FocusLinks>(usable && stored ? stored.links : NO_LINKS)

  // Con la cuenta atrás basada en la hora de fin, sigue exacta aunque la pestaña se frene.
  const deadline = useRef<number>(usable && stored?.status === 'running' ? stored.deadline : 0)
  const startedAt = useRef<string>(usable && stored ? stored.startedAt : '')

  // Siempre lo último, para los temporizadores y para guardar la sesión sin datos viejos.
  const latest = useRef({ minutes, links, remaining, status })
  latest.current = { minutes, links, remaining, status }

  const record = useCallback(
    (actualMinutes: number, completed: boolean) => {
      if (actualMinutes < 1) return
      const { minutes: planned, links: l } = latest.current
      dispatch({
        type: 'addSession',
        session: {
          id: uid('foc'),
          startedAt: startedAt.current || new Date().toISOString(),
          date: todayISO(),
          plannedMinutes: planned,
          actualMinutes: Math.round(actualMinutes),
          completed,
          taskId: l.taskId || null,
          goalId: null,
          subjectId: l.subjectId || null,
          examId: l.examId || null,
          label: completed ? t('focus.sessionLabel') : t('focus.sessionLabelEarly'),
        },
      })
    },
    [dispatch, t],
  )

  // Terminó mientras la app estaba cerrada: se guarda ahora, una sola vez.
  const savedAway = useRef(false)
  useEffect(() => {
    if (!finishedWhileAway || savedAway.current || !stored) return
    savedAway.current = true
    record(stored.minutes, true)
  }, [finishedWhileAway, stored, record])

  const finish = useCallback(() => {
    setRemaining(0)
    setStatus('complete')
    playChime()
    record(latest.current.minutes, true)
    // Si no se está mirando el temporizador, también un aviso del sistema (llega al reloj si lo tienes emparejado).
    const watching = !document.hidden && window.location.hash.startsWith('#/focus')
    if (!watching && loadPrefs().enabled) {
      void showNotice({
        title: t('focus.doneTitle'),
        body: t('focus.doneBody', { duration: formatDuration(latest.current.minutes) }),
        url: '#/focus',
        tag: 'dayflow-focus-done',
      })
    }
  }, [record, t])

  // Cuenta atrás.
  useEffect(() => {
    if (status !== 'running') return
    const tick = () => {
      const left = deadline.current - Date.now()
      if (left <= 0) {
        finish()
        return
      }
      setRemaining(left)
    }
    tick()
    const handle = window.setInterval(tick, 250)
    // Al volver a la pestaña el temporizador del navegador pudo haberse frenado: se comprueba al momento.
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(handle)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [status, finish])

  // Se guarda para que recargar la página no pierda la sesión. En marcha vale la hora de fin;
  // en pausa, lo que quedaba (solo cambia al pausar, así que no se reescribe a cada tic).
  const pausedRemaining = status === 'paused' ? remaining : 0
  useEffect(() => {
    if (status !== 'running' && status !== 'paused') {
      writeStored(null)
      return
    }
    writeStored({
      status,
      minutes,
      deadline: deadline.current,
      remaining: pausedRemaining,
      startedAt: startedAt.current,
      links,
    })
  }, [status, minutes, links, pausedRemaining])

  // El título de la pestaña lleva la cuenta atrás en cualquier pantalla.
  useEffect(() => {
    document.title =
      status === 'running' || status === 'paused' ? `${clockText(remaining)} · DayFlow` : 'DayFlow'
  }, [status, remaining])
  useEffect(
    () => () => {
      document.title = 'DayFlow'
    },
    [],
  )

  const start = useCallback(() => {
    const total = latest.current.minutes * 60_000
    startedAt.current = new Date().toISOString()
    deadline.current = Date.now() + total
    setRemaining(total)
    setStatus('running')
  }, [])

  const pause = useCallback(() => {
    setRemaining(Math.max(0, deadline.current - Date.now()))
    setStatus('paused')
  }, [])

  const resume = useCallback(() => {
    deadline.current = Date.now() + latest.current.remaining
    setStatus('running')
  }, [])

  const stop = useCallback(() => {
    const { minutes: planned, remaining: left, status: current } = latest.current
    // En marcha, lo que queda se lee de la hora de fin: el valor guardado puede ir un tic por detrás.
    const leftNow = current === 'running' ? Math.max(0, deadline.current - Date.now()) : Math.max(0, left)
    const elapsedMin = (planned * 60_000 - leftNow) / 60_000
    record(elapsedMin, false)
    setStatus('idle')
    setRemaining(planned * 60_000)
    if (elapsedMin >= 1) toast(t('focus.logged', { duration: formatDuration(elapsedMin) }), { tone: 'info' })
  }, [record, toast, t])

  const reset = useCallback(() => {
    setStatus('idle')
    setRemaining(latest.current.minutes * 60_000)
  }, [])

  const setMinutes = useCallback((value: number) => {
    setMinutesState(value)
    const { status: current } = latest.current
    if (current === 'idle' || current === 'complete') {
      setRemaining(value * 60_000)
      setStatus('idle')
    }
  }, [])

  const setLinks = useCallback((patch: Partial<FocusLinks>) => setLinksState((l) => ({ ...l, ...patch })), [])

  const acknowledge = useCallback(() => {
    const { minutes: planned, links: l } = latest.current
    setStatus('idle')
    setRemaining(planned * 60_000)
    if (l.taskId) {
      const task = state.tasks.find((x) => x.id === l.taskId)
      if (task && task.status !== 'done') {
        toast(t('focus.savedAsk'), {
          actionLabel: t('focus.markDone'),
          onAction: () => dispatch({ type: 'toggleTask', id: task.id }),
        })
        return
      }
    }
    toast(t('focus.saved'))
  }, [state.tasks, toast, t, dispatch])

  const value = useMemo<FocusValue>(
    () => ({
      status,
      minutes,
      remaining,
      links,
      setMinutes,
      setLinks,
      start,
      pause,
      resume,
      stop,
      reset,
      acknowledge,
    }),
    [status, minutes, remaining, links, setMinutes, setLinks, start, pause, resume, stop, reset, acknowledge],
  )

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
}

export function useFocus(): FocusValue {
  const ctx = useContext(FocusContext)
  if (!ctx) throw new Error('useFocus must be used inside <FocusProvider>')
  return ctx
}
