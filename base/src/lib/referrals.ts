import { ApiError, request } from './api'

export type Referral = { code: string; url: string | null; invitedCount: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isReferralUrl(value: unknown, code: string): value is string | null {
  if (value === null) return true
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    const username = /^\/([A-Za-z][A-Za-z0-9_]{4,31})$/.exec(url.pathname)?.[1]
    return !!username && /bot$/i.test(username)
      && url.origin === 'https://t.me' && url.protocol === 'https:'
      && value === `https://t.me/${username}?start=ref_${code}`
  } catch {
    return false
  }
}

export async function fetchReferral(): Promise<Referral> {
  if (!window.Telegram?.WebApp?.initData) throw new ApiError('Откройте магазин в Telegram, чтобы увидеть приглашения.', 401)
  let body: unknown
  try {
    body = await request('/api/referrals/me', {}, true)
  } catch (cause) {
    const status = cause instanceof ApiError ? cause.status : 0
    // Do not render an untrusted response message that might contain account data.
    throw new ApiError(status === 401 || status === 403
      ? 'Доступ не подтверждён. Откройте магазин заново в Telegram.'
      : 'Не удалось загрузить приглашения. Повторите попытку.', status)
  }
  const referral = isRecord(body) ? body.referral : undefined
  if (!isRecord(referral) || typeof referral.code !== 'string' || referral.code.length !== 24 || !/^[A-Za-z0-9_-]{24}$/.test(referral.code)
    || typeof referral.invitedCount !== 'number' || !Number.isSafeInteger(referral.invitedCount) || referral.invitedCount < 0
    || !isReferralUrl(referral.url, referral.code)) {
    throw new ApiError('Не удалось прочитать приглашения. Повторите загрузку.')
  }
  return { code: referral.code, url: referral.url, invitedCount: referral.invitedCount }
}
