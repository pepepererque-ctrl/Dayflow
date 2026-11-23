import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer as TimerIcon,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Field'
import { ProgressRing } from '@/components/ui/Progress'
import { cn } from '@/lib/cn'
import { colorVar } from '@/lib/constants'
import { formatDuration, formatShortDate } from '@/lib/date'
import { listExams } from '@/lib/exams'
import { useT } from '@/i18n/I18nProvider'
import { useRelativeDay } from '@/i18n/useRelativeDay'
import { useRoute } from '@/lib/router'
import { isOpenSubject, subjectShort } from '@/lib/subjects'
import { useApp } from '@/store/AppStore'
import { clockText, useFocus } from '@/store/FocusProvider'

export function FocusPage() {
  const { state, today } = useApp()
  const route = useRoute()
  const t = useT()
  const relDay = useRelativeDay()
  const { status, minutes, remaining, links, setMinutes, setLinks, start, pause, resume, stop, reset, acknowledge } =
    useFocus()

  const presets = state.settings.focusPresets
  const [immersive, setImmersive] = useState(false)

  // Si se llega desde una tarea, un examen o una asignatura, la sesión se vincula a ello
  // (salvo que ya haya una en curso, que no se toca).
  const arrived = useRef(false)
  useEffect(() => {
    if (arrived.current) return
    arrived.current = true
    const { task, exam, subject } = route.query
    if ((status === 'running' || status === 'paused') || (!task && !exam && !subject)) return
    setLinks({
      taskId: task ?? '',
      examId: exam ?? '',
      // Hereda la asignatura de la tarea o del examen sin que haya que elegirla otra vez.
      subjectId:
        subject ??
        state.tasks.find((x) => x.id === task)?.subjectId ??
        state.subjects.find((x) => x.evaluation.some((e) => e.id === exam))?.id ??
        '',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const linkTaskId = links.taskId
  const linkExamId = links.examId
  const linkSubjectId = links.subjectId

  const openTasks = useMemo(
    () => state.tasks.filter((t) => t.status !== 'done').slice(0, 60),
    [state.tasks],
  )
  // Los exámenes por venir y sin nota, más el elegido aunque ya no encaje (para que no desaparezca de la lista).
  const examChoices = useMemo(() => {
    const { upcoming, past } = listExams(state.subjects, today)
    const open = upcoming.filter((e) => e.item.grade === null)
    if (!linkExamId || open.some((e) => e.item.id === linkExamId)) return open
    const chosen = [...upcoming, ...past].find((e) => e.item.id === linkExamId)
    return chosen ? [chosen, ...open] : open
  }, [state.subjects, today, linkExamId])
  const subjectChoices = useMemo(
    () => state.subjects.filter((s) => isOpenSubject(s) || s.id === linkSubjectId),
    [state.subjects, linkSubjectId],
  )

  const todaySessions = state.sessions.filter((s) => s.date === today)
  const todayMinutes = todaySessions.reduce((sum, s) => sum + s.actualMinutes, 0)
  const recent = state.sessions.slice(0, 6)

  const stopSession = () => {
    stop()
    setImmersive(false)
  }
  const finishSession = () => {
    acknowledge()
    setImmersive(false)
  }
  const pickPreset = (value: number) => setMinutes(value)

  // Escape leaves the distraction-free view.
  useEffect(() => {
    if (!immersive) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImmersive(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [immersive])

  // The immersive view has no controls, so surface the finished session by
  // dropping back to the full screen where Done and the summary live.
  useEffect(() => {
    if (immersive && status === 'complete') setImmersive(false)
  }, [immersive, status])

  /** Entering with an idle timer would strand the user with no way to start. */
  const enterImmersive = () => {
    if (status === 'idle' || status === 'complete') start()
    setImmersive(true)
  }

  const progress = 1 - remaining / Math.max(1, minutes * 60_000)
  const linkedTask = state.tasks.find((t) => t.id === linkTaskId)
  const linkedExam = examChoices.find((e) => e.item.id === linkExamId)

  const timerFace = (
    <div className="flex flex-col items-center">
      <ProgressRing value={status === 'idle' ? 0 : progress} size={240} thickness={12} color="brand">
        <span className="tnum text-[50px] font-semibold tracking-tight text-ink">
          {clockText(remaining)}
        </span>
        <span className="mt-1 text-xs font-medium text-ink-3">
          {status === 'running'
            ? t('focus.focusing')
            : status === 'paused'
              ? t('focus.paused')
              : status === 'complete'
                ? t('focus.complete')
                : t('focus.sessionOf', { n: minutes })}
        </span>
      </ProgressRing>

      {linkedTask || linkedExam ? (
        <p className="mt-5 max-w-xs text-center text-sm text-ink-2">
          {linkedTask ? t('focus.workingOn') : t('focus.studyingFor')}{' '}
          <span className="font-semibold text-ink">
            {linkedTask
              ? `${linkedTask.title}${linkedExam ? ` · ${t('focus.forExam', { name: linkedExam.item.name })}` : ''}`
              : linkedExam?.item.name}
          </span>
        </p>
      ) : null}

      <div className="mt-7 flex items-center gap-2">
        {status === 'idle' ? (
          <Button variant="primary" size="lg" onClick={start}>
            <Play size={17} />
            {t('focus.start')}
          </Button>
        ) : null}

        {status === 'running' ? (
          <>
            <Button variant="secondary" size="lg" onClick={pause}>
              <Pause size={17} />
              {t('focus.pause')}
            </Button>
            <Button variant="secondary" size="lg" onClick={stopSession}>
              <Square size={15} />
              Stop
            </Button>
          </>
        ) : null}

        {status === 'paused' ? (
          <>
            <Button variant="primary" size="lg" onClick={resume}>
              <Play size={17} />
              {t('focus.resume')}
            </Button>
            <Button variant="secondary" size="lg" onClick={reset}>
              <RotateCcw size={15} />
              {t('focus.reset')}
            </Button>
            <Button variant="secondary" size="lg" onClick={stopSession}>
              <Square size={15} />
              Stop
            </Button>
          </>
        ) : null}

        {status === 'complete' ? (
          <Button variant="primary" size="lg" onClick={finishSession}>
            <Check size={17} />
            {t('focus.done')}
          </Button>
        ) : null}
      </div>
    </div>
  )

  if (immersive) {
    // Rendered through a portal: the page-transition wrapper keeps a transform,
    // which would otherwise make this fixed overlay position against that box
    // instead of the viewport.
    return createPortal(
      <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-canvas p-6 animate-[fade_0.25s_ease-out_both]">
        <button
          type="button"
          onClick={() => setImmersive(false)}
          aria-label={t('focus.exitImmersive')}
          className="absolute right-5 top-5 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Minimize2 size={15} />
          {t('focus.exit')}
        </button>

        {/* Nothing but the countdown — that is the whole point of the mode. */}
        <ProgressRing value={progress} size={320} thickness={14} color="brand">
          <span className="tnum text-[76px] font-semibold leading-[1.1] tracking-tight text-ink">
            {clockText(remaining)}
          </span>
        </ProgressRing>
      </div>,
      document.body,
    )
  }

  return (
    <>
      <PageHeader
        title={t('focus.title')}
        subtitle={
          todayMinutes
            ? t('focus.subtitle', {
                duration: formatDuration(todayMinutes),
                n: todaySessions.length,
              })
            : t('focus.subtitleEmpty')
        }
        actions={
          <Button variant="secondary" onClick={enterImmersive}>
            <Maximize2 size={15} />
            {t('focus.immersive')}
          </Button>
        }
      />

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-col items-center px-5 py-8 sm:py-10">
            <div className="mb-8 flex flex-wrap justify-center gap-2">
              {presets.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => pickPreset(value)}
                  aria-pressed={minutes === value}
                  disabled={status === 'running' || status === 'paused'}
                  className={cn(
                    'rounded-xl border px-4 py-2 text-sm font-semibold transition-all',
                    minutes === value
                      ? 'border-brand bg-brand-soft text-brand-ink'
                      : 'border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink',
                    (status === 'running' || status === 'paused') && 'opacity-50',
                  )}
                >
                  {t('focus.minutes', { n: value })}
                </button>
              ))}
            </div>

            {timerFace}
          </div>

          <div className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
            {subjectChoices.length ? (
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="focus-subject" className="text-sm font-medium text-ink-2">
                  {t('focus.linkSubject')}
                </label>
                <Select
                  id="focus-subject"
                  value={linkSubjectId}
                  onChange={(e) => {
                    // Un examen de otra asignatura ya no encaja.
                    const examSubject = state.subjects.find((s) => s.evaluation.some((x) => x.id === linkExamId))
                    setLinks({
                      subjectId: e.target.value,
                      ...(examSubject && examSubject.id !== e.target.value ? { examId: '' } : {}),
                    })
                  }}
                  disabled={status === 'running'}
                >
                  <option value="">{t('focus.noSubject')}</option>
                  {subjectChoices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <label htmlFor="focus-task" className="text-sm font-medium text-ink-2">
                {t('focus.linkTask')}
              </label>
              <Select
                id="focus-task"
                value={linkTaskId}
                onChange={(e) => {
                  const subjectOfTask = state.tasks.find((x) => x.id === e.target.value)?.subjectId
                  setLinks({ taskId: e.target.value, ...(subjectOfTask ? { subjectId: subjectOfTask } : {}) })
                }}
                disabled={status === 'running'}
              >
                <option value="">{t('focus.noTask')}</option>
                {openTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="focus-exam" className="text-sm font-medium text-ink-2">
                {t('focus.linkExam')}
              </label>
              <Select
                id="focus-exam"
                value={linkExamId}
                onChange={(e) => {
                  // Estudiar para un examen es estudiar esa asignatura.
                  const entry = examChoices.find((x) => x.item.id === e.target.value)
                  setLinks({ examId: e.target.value, ...(entry ? { subjectId: entry.subject.id } : {}) })
                }}
                disabled={status === 'running'}
              >
                <option value="">{t('focus.noExam')}</option>
                {examChoices.map((x) => (
                  <option key={x.item.id} value={x.item.id}>
                    {t('focus.examOption', { name: x.item.name, subject: x.subject.name, date: formatShortDate(x.date) })}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title={t('focus.todayCard')} icon={<TimerIcon size={16} />} />
            <div className="p-5 pt-3">
              <p className="tnum text-3xl font-semibold leading-[1.1] tracking-tight text-ink">
                {formatDuration(todayMinutes)}
              </p>
              <p className="mt-1.5 text-sm text-ink-3">
                {t('focus.target', { duration: formatDuration(state.settings.dailyFocusTargetMin) })}
              </p>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-500"
                  style={{
                    width: `${Math.min(100, (todayMinutes / Math.max(1, state.settings.dailyFocusTargetMin)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('focus.recent')} subtitle={t('focus.recentSub', { n: state.sessions.length })} />
            <div className="p-4 pt-2">
              {recent.length ? (
                <ul className="space-y-2">
                  {recent.map((s) => {
                    const task = s.taskId ? state.tasks.find((t) => t.id === s.taskId) : null
                    const goal = s.goalId ? state.goals.find((g) => g.id === s.goalId) : null
                    const exam = s.examId
                      ? state.subjects.flatMap((x) => x.evaluation).find((e) => e.id === s.examId)
                      : null
                    const subject = s.subjectId ? state.subjects.find((x) => x.id === s.subjectId) : null
                    return (
                      <li
                        key={s.id}
                        className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
                      >
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                            s.completed ? 'bg-brand-soft text-brand-ink' : 'bg-surface-3 text-ink-3',
                          )}
                        >
                          {s.completed ? <Check size={13} strokeWidth={3} /> : <Square size={11} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {task?.title ?? exam?.name ?? goal?.title ?? subject?.name ?? t('focus.sessionLabel')}
                          </p>
                          <p className="truncate text-2xs text-ink-3">
                            {relDay(s.date, today)}
                            {subject && (task || exam || goal) ? ` · ${subjectShort(subject)}` : ''}
                            {exam && task ? ` · ${t('focus.forExam', { name: exam.name })}` : ''}
                          </p>
                        </div>
                        <span
                          className="tnum shrink-0 text-xs font-semibold"
                          style={{ color: s.completed ? colorVar('emerald') : 'var(--ink-3)' }}
                        >
                          {s.actualMinutes}m
                        </span>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <EmptyState
                  compact
                  icon={<TimerIcon size={18} />}
                  title={t('focus.noSessionsTitle')}
                  description={t('focus.noSessionsBody')}
                />
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
