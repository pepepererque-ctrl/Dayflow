import { useEffect } from 'react'
import { Check, Pause, Play, Square } from 'lucide-react'
import { cn } from '@/lib/cn'
import { navigate, useRoute } from '@/lib/router'
import { useApp } from '@/store/AppStore'
import { clockText, useFocus } from '@/store/FocusProvider'
import { ProgressRing } from '@/components/ui/Progress'
import { useT } from '@/i18n/I18nProvider'

/**
 * El temporizador de enfoque, como una notificación fija arriba a la derecha, mientras
 * se está en cualquier otro apartado. En la pantalla de Enfoque no se muestra: ya está ahí.
 */
export function FocusChip() {
  const { state } = useApp()
  const route = useRoute()
  const t = useT()
  const { status, minutes, remaining, links, pause, resume, stop, acknowledge } = useFocus()
  const visible = status !== 'idle' && route.name !== 'focus'

  // Le avisa al contenido de la página para que deje sitio arriba (ver `.app-content` en index.css).
  useEffect(() => {
    const root = document.documentElement
    if (visible) root.setAttribute('data-focus-chip', '')
    else root.removeAttribute('data-focus-chip')
    return () => root.removeAttribute('data-focus-chip')
  }, [visible])

  if (!visible) return null

  const task = state.tasks.find((x) => x.id === links.taskId)
  const exam = state.subjects.flatMap((s) => s.evaluation).find((e) => e.id === links.examId)
  const subject = state.subjects.find((s) => s.id === links.subjectId)
  const label = task?.title ?? exam?.name ?? subject?.name ?? t('focus.chipDefault')
  const done = status === 'complete'
  const progress = 1 - remaining / Math.max(1, minutes * 60_000)

  const control =
    'inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 transition-colors ' +
    'hover:bg-surface-3 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-ring)]'

  return (
    <div
      role="group"
      aria-label={t('focus.chip')}
      // En el móvil queda bajo la cabecera de la pantalla; en el ordenador, en la esquina.
      className="fixed right-3 top-[4.25rem] z-[60] animate-[pop_0.25s_ease-out_both] md:right-5 md:top-4"
    >
      <div
        className={cn(
          'flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-2xl border bg-surface py-2 pl-2.5 pr-1.5 shadow-pop',
          done ? 'border-brand' : 'border-line-strong',
        )}
      >
        <button
          type="button"
          onClick={() => navigate('focus')}
          aria-label={t('focus.chipOpen')}
          className="flex min-w-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-ring)]"
        >
          <ProgressRing value={done ? 1 : progress} size={34} thickness={4} color="brand">
            {done ? <Check size={14} strokeWidth={3} className="text-brand" /> : null}
          </ProgressRing>
          <span className="min-w-0">
            <span className="tnum block text-base font-semibold leading-tight text-ink">
              {done ? t('focus.complete') : clockText(remaining)}
            </span>
            <span className="block max-w-[11rem] truncate text-xs text-ink-3">{label}</span>
          </span>
        </button>

        {done ? (
          <button type="button" onClick={acknowledge} className={cn(control, 'w-auto gap-1.5 px-2.5 text-sm font-medium')}>
            {t('focus.done')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={status === 'running' ? pause : resume}
              aria-label={status === 'running' ? t('focus.pause') : t('focus.resume')}
              className={control}
            >
              {status === 'running' ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button type="button" onClick={stop} aria-label={t('focus.chipStop')} className={control}>
              <Square size={13} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
