import { useId, useState } from 'react'
import { ACHIEVEMENTS } from './data'
import type { ActionResult, CareerStageProgress, Language, Pair, Simulator } from './types'
import './career.css'

type CareerTarget = CareerStageProgress['target']
type CareerStageContract = CareerStageProgress

type CareerViewProps = {
  sim: Simulator
  lang: Language
  onChange: () => void
  onNavigate: (target: CareerTarget) => void
}

type Copy = (ru: string, en: string) => string

const selectPair = (pair: Pair, lang: Language) => pair[lang === 'ru' ? 0 : 1]
const clampProgress = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

function useCareerView(sim: Simulator, lang: Language, onChange: () => void) {
  const [result, setResult] = useState<ActionResult | null>(null)
  const t: Copy = (ru, en) => lang === 'ru' ? ru : en
  const number = (value: number) => value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 0 })
  const credits = (value: number) => `${number(value)} ${t('кр.', 'cr.')}`

  const claim = (id: string) => {
    setResult(sim.claimCareerStage(id))
    onChange()
  }

  const claimAchievement = (id: string) => {
    setResult(sim.claimAchievement(id))
    onChange()
  }

  return { career: sim.career, result, t, number, credits, claim, claimAchievement }
}

function ClaimButton({ stage, lang, credits, onClaim }: {
  stage: CareerStageContract
  lang: Language
  credits: (value: number) => string
  onClaim: (id: string) => void
}) {
  const t: Copy = (ru, en) => lang === 'ru' ? ru : en
  return <button type="button" className="career-view__action career-view__claim" onClick={() => onClaim(stage.id)}>
    {t('Получить', 'Claim')} · {credits(stage.reward)}
  </button>
}

function StageProgress({ stage, lang, number }: {
  stage: CareerStageContract
  lang: Language
  number: (value: number) => string
}) {
  const t: Copy = (ru, en) => lang === 'ru' ? ru : en
  const progress = clampProgress(stage.progress)
  const percent = Math.round(progress * 100)
  const title = selectPair(stage.title, lang)

  return <div className="career-view__progress">
    <div className="career-view__progress-label">
      <span>{t('Прогресс', 'Progress')}</span>
      <output>{number(percent)}%</output>
    </div>
    <progress max="1" value={progress} aria-label={`${title}: ${number(percent)}%`} />
  </div>
}

function StageAction({ stage, lang, credits, onClaim, onNavigate }: {
  stage: CareerStageContract
  lang: Language
  credits: (value: number) => string
  onClaim: (id: string) => void
  onNavigate: (target: CareerTarget) => void
}) {
  if (stage.status === 'ready') {
    return <ClaimButton stage={stage} lang={lang} credits={credits} onClaim={onClaim} />
  }

  if (stage.status === 'active') {
    if (stage.target === 'scene') return null
    return <button type="button" className="career-view__action" onClick={() => onNavigate(stage.target)}>
      {selectPair(stage.action, lang)}
    </button>
  }

  return null
}

export function CareerGuide({ sim, lang, onChange, onNavigate }: CareerViewProps) {
  const headingId = useId()
  const { career, result, t, number, credits, claim } = useCareerView(sim, lang, onChange)
  const current = career.current
  const currentTitle = current ? selectPair(current.title, lang) : ''

  return <section className="career-view career-guide" aria-labelledby={headingId} data-career-guide>
    {career.completed ? <>
      <div className="career-guide__copy">
        <h2 id={headingId}>{t('Карьера завершена', 'Career complete')}</h2>
        <p role="status">{t('Все этапы пройдены. Песочница остаётся доступна.', 'All stages are complete. The sandbox is still available.')}</p>
      </div>
      <button type="button" className="career-view__action" onClick={() => onNavigate('scene')}>
        {t('Продолжить в песочнице', 'Continue in sandbox')}
      </button>
    </> : current ? <>
      <div className="career-guide__copy">
        <h2 id={headingId}>{currentTitle}</h2>
        <p>{selectPair(current.description, lang)}</p>
      </div>
      <div className="career-guide__controls">
        <StageProgress stage={current} lang={lang} number={number} />
        {(current.status === 'ready' || current.target !== 'scene') && <div className="career-guide__actions">
          <StageAction stage={current} lang={lang} credits={credits} onClaim={claim} onNavigate={onNavigate} />
          {current.status === 'ready' && current.target !== 'scene' && <button type="button" className="career-view__action" onClick={() => onNavigate(current.target)}>
            {selectPair(current.action, lang)}
          </button>}
        </div>}
      </div>
    </> : <>
      <div className="career-guide__copy">
        <h2 id={headingId}>{t('Карьера', 'Career')}</h2>
        <p>{t('Сейчас нет активного этапа. Песочница остаётся доступна.', 'There is no active stage right now. The sandbox is still available.')}</p>
      </div>
      <button type="button" className="career-view__action" onClick={() => onNavigate('scene')}>
        {t('Открыть песочницу', 'Open sandbox')}
      </button>
    </>}
    {result && <p className="career-view__feedback" role="status" aria-live="polite">{selectPair(result.message, lang)}</p>}
  </section>
}

export function CareerPanel({ sim, lang, onChange, onNavigate }: CareerViewProps) {
  const headingId = useId()
  const { career, result, t, number, credits, claim, claimAchievement } = useCareerView(sim, lang, onChange)
  const total = Math.max(0, career.total)
  const completedCount = Math.max(0, career.completedCount)
  const overallProgress = total > 0 ? clampProgress(completedCount / total) : 0
  const overallPercent = Math.round(overallProgress * 100)

  return <section className="career-view career-panel" aria-labelledby={headingId}
    data-career-panel data-career-completed={career.completed ? 'true' : undefined}>
    <header className="career-panel__header">
      <h2 id={headingId}>{t('Путь к квалификации', 'Qualification path')}</h2>
      <p>{t('Выполняйте этапы по порядку. Результаты сохраняются в этом браузере.', 'Complete the stages in order. Progress is saved in this browser.')}</p>
    </header>

    <div className="career-panel__body">
      <div className="career-panel__overview">
        <div className="career-panel__count">
          <strong>{number(completedCount)} / {number(total)}</strong>
          <span>{t('Этапов завершено', 'Stages completed')}</span>
        </div>
        <progress max="1" value={overallProgress} aria-label={`${t('Общий прогресс', 'Overall progress')}: ${number(overallPercent)}%`} />
      </div>

      {career.stages.length > 0 ? <ol className="career-panel__stages" aria-label={t('Этапы карьеры', 'Career stages')}>
        {career.stages.map((stage: CareerStageProgress) => {
          const status = stage.status
          const isCurrent = career.current?.id === stage.id
          const statusText = status === 'claimed' ? t('Награда получена', 'Claimed')
            : status === 'ready' ? t('Можно получить', 'Ready to claim')
              : status === 'active' ? t('Выполняется', 'In progress')
                : t('Закрыт', 'Locked')

          return <li className={`career-panel__stage career-panel__stage--${status}`} key={stage.id} data-career-stage data-stage-id={stage.id}
            data-status={status}
            aria-current={isCurrent ? 'step' : undefined}>
            <div className="career-panel__stage-heading">
              <h3>{selectPair(stage.title, lang)}</h3>
              <span className="career-panel__status">{statusText}</span>
            </div>
            <p className="career-panel__description">{selectPair(stage.description, lang)}</p>
            {selectPair(stage.hint, lang).trim() && <p className="career-panel__hint">{selectPair(stage.hint, lang)}</p>}
            <StageProgress stage={stage} lang={lang} number={number} />
            {stage.status === 'ready' && <div className="career-panel__reward">
              <span>{t('Награда', 'Reward')}: {credits(stage.reward)}</span>
              <ClaimButton stage={stage} lang={lang} credits={credits} onClaim={claim} />
            </div>}
            {stage.status === 'active' && <div className="career-panel__reward">
              <span>{t('Награда', 'Reward')}: {credits(stage.reward)}</span>
              <StageAction stage={stage} lang={lang} credits={credits} onClaim={claim} onNavigate={onNavigate} />
            </div>}
          </li>
        })}
      </ol> : <p className="career-panel__empty">{t('Этапы карьеры пока недоступны.', 'Career stages are not available yet.')}</p>}

      {career.completed ? <section className="career-panel__completion" aria-label={t('Карьера завершена', 'Career complete')}>
        <div>
          <h3>{t('Карьера завершена', 'Career complete')}</h3>
          <p role="status">{t('Все этапы пройдены. Песочница остаётся доступна.', 'All stages are complete. The sandbox is still available.')}</p>
        </div>
        <button type="button" className="career-view__action" onClick={() => onNavigate('scene')}>
          {t('Продолжить в песочнице', 'Continue in sandbox')}
        </button>
      </section> : <p className="career-panel__sandbox-note">{t('Песочница остаётся доступна в любое время.', 'The sandbox remains available at any time.')}</p>}

      <section className="career-panel__achievements" aria-labelledby={`${headingId}-achievements`}>
        <header className="career-panel__achievements-heading">
          <div>
            <h3 id={`${headingId}-achievements`}>{t('Цели песочницы', 'Sandbox goals')}</h3>
            <p>{t('Отдельно от квалификации. Выполняйте в любом порядке.', 'Separate from qualification. Complete these in any order.')}</p>
          </div>
          <span>{number(ACHIEVEMENTS.filter(achievement => achievement.progress(sim.save) >= 1).length)} / {number(ACHIEVEMENTS.length)}</span>
        </header>
        <ul className="career-panel__achievement-list ew-achievements" aria-label={t('Цели песочницы', 'Sandbox goals')}>
          {ACHIEVEMENTS.map(achievement => {
            const progress = clampProgress(achievement.progress(sim.save))
            const percent = Math.round(progress * 100)
            const claimed = sim.save.claimed.includes(achievement.id)
            const title = selectPair(achievement.name, lang)

            return <li className="career-panel__achievement ew-achievement" key={achievement.id} data-claimed={claimed || undefined}>
              <div className="career-panel__achievement-copy">
                <h4>{title}</h4>
                <p>{selectPair(achievement.description, lang)}</p>
                <div className="career-panel__achievement-progress">
                  <progress max="1" value={progress} aria-label={`${title}: ${number(percent)}%`} />
                  <span>{number(percent)}%</span>
                </div>
              </div>
              <button type="button" className="career-view__action" disabled={claimed || progress < 1}
                onClick={() => claimAchievement(achievement.id)}>
                {claimed ? t('Получено', 'Claimed') : `${t('Получить', 'Claim')} · ${credits(achievement.reward)}`}
              </button>
            </li>
          })}
        </ul>
      </section>

      {result && <p className="career-view__feedback" role="status" aria-live="polite">{selectPair(result.message, lang)}</p>}
    </div>
  </section>
}
