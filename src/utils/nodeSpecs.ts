/**
 * 每台机器的标称配置和流量重置日（主题设置 `nodeSpecs`）。
 *
 * 主题设置存一张表（JSON 字符串或对象）：
 *   { uuid: { memGB?, diskGB?, resetDay?, resetTz? } }
 * memGB / diskGB 是商家标称的内存 / 硬盘（卡片上当分母显示，系统实际看到的总是少一点）。
 * resetDay / resetTz 要和这台 komari-agent 的 `--month-rotate` 以及主机时区一致：
 * 探针在主机本地时间重置日 0 点清零，月份没有这一天就顺延到下个月 1 号。
 */

export interface NodeSpec {
  memGB?: number
  diskGB?: number
  resetDay?: number
  resetTz?: string
}

export type NodeSpecMap = Record<string, NodeSpec>

const MiB = 1024 ** 2
const GiB = 1024 ** 3
const DAY_MS = 86_400_000
const SGT_OFFSET_MS = 8 * 3_600_000
const MAX_ENTRIES = 5_000
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

export function parseNodeSpecs(value: unknown): NodeSpecMap {
  let parsed: unknown = value
  try {
    if (typeof value === 'string')
      parsed = JSON.parse(value)
  }
  catch {
    return {}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return {}
  const result: NodeSpecMap = {}
  for (const [uuid, raw] of Object.entries(parsed as Record<string, unknown>).slice(0, MAX_ENTRIES)) {
    if (!uuid.trim() || UNSAFE_KEYS.has(uuid) || !raw || typeof raw !== 'object' || Array.isArray(raw))
      continue
    const item = raw as Record<string, unknown>
    const spec: NodeSpec = {}
    const mem = positive(item.memGB)
    const disk = positive(item.diskGB)
    if (mem !== null)
      spec.memGB = mem
    if (disk !== null)
      spec.diskGB = disk
    if (typeof item.resetDay === 'number' && Number.isInteger(item.resetDay) && item.resetDay >= 1 && item.resetDay <= 31)
      spec.resetDay = item.resetDay
    if (typeof item.resetTz === 'string' && item.resetTz.trim())
      spec.resetTz = item.resetTz.trim()
    result[uuid] = spec
  }
  return result
}

function trim1(value: number): string {
  return String(Number(value.toFixed(1)))
}

/** 标称容量（GB）→ 文本：不到 1 GB 写 MB，1024 GB 起写 TB，最多一位小数。 */
export function formatNominalSize(gb: number): string {
  if (gb < 1)
    return `${Math.round(gb * 1024)} MB`
  if (gb >= 1024)
    return `${trim1(gb / 1024)} TB`
  return `${trim1(gb)} GB`
}

export function nominalMemoryText(spec: NodeSpec | undefined, reportedBytes: number): string {
  if (spec?.memGB)
    return formatNominalSize(spec.memGB)
  if (!Number.isFinite(reportedBytes) || reportedBytes <= 0)
    return '-'
  // 没配置时向上取整：不到 1 GB 按 128 MB 一档，否则按整 GB。
  if (reportedBytes < GiB)
    return formatNominalSize(Math.ceil(reportedBytes / (128 * MiB)) * 128 / 1024)
  return formatNominalSize(Math.ceil(reportedBytes / GiB))
}

export function nominalDiskText(spec: NodeSpec | undefined, reportedBytes: number): string {
  if (spec?.diskGB)
    return formatNominalSize(spec.diskGB)
  if (!Number.isFinite(reportedBytes) || reportedBytes <= 0)
    return '-'
  return formatNominalSize(Math.ceil(reportedBytes / GiB))
}

/** 内存用量：不到 1 GB 写整数 MB，其余交给通用格式化。 */
export function formatMemoryUsed(bytes: number, format: (value: number) => string): string {
  if (Number.isFinite(bytes) && bytes >= 0 && bytes < GiB)
    return `${Math.round(bytes / MiB)} MB`
  return format(bytes)
}

interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function zoneFormatter(tz: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(tz)
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      })
    }
    catch {
      formatter = zoneFormatter('UTC')
    }
    formatterCache.set(tz, formatter)
  }
  return formatter
}

function zonedParts(ms: number, tz: string): ZonedParts {
  const parts: Record<string, number> = {}
  for (const part of zoneFormatter(tz).formatToParts(ms)) {
    if (part.type !== 'literal')
      parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year ?? 1970,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: (parts.hour ?? 0) % 24,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  }
}

function offsetMs(ms: number, tz: string): number {
  const p = zonedParts(ms, tz)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

/** 主机时区里 year-month-day 0 点对应的时间戳。 */
function zonedMidnight(year: number, month: number, day: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day)
  let utc = guess - offsetMs(guess, tz)
  const second = offsetMs(utc, tz)
  if (second !== guess - utc)
    utc = guess - second
  return utc
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** 和 komari-agent getActualResetDate 一样：月份没有这一天就顺延到下个月 1 号。 */
function actualResetDate(year: number, month: number, resetDay: number, tz: string): number {
  if (resetDay <= daysInMonth(year, month))
    return zonedMidnight(year, month, resetDay, tz)
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  return zonedMidnight(nextYear, nextMonth, 1, tz)
}

export function nextTrafficResetAt(resetDay: number, tz: string | undefined, nowMs: number): number | null {
  if (!Number.isInteger(resetDay) || resetDay < 1 || resetDay > 31 || !Number.isFinite(nowMs))
    return null
  const zone = tz || 'UTC'
  const now = zonedParts(nowMs, zone)
  let year = now.year
  let month = now.month
  for (let i = 0; i < 3; i++) {
    const candidate = actualResetDate(year, month, resetDay, zone)
    if (candidate > nowMs)
      return candidate
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return null
}

/** 当前重置周期已经过去的百分比（0–100）；没配置重置日返回 null。 */
export function trafficCyclePercent(spec: NodeSpec | undefined, nowMs: number): number | null {
  if (!spec?.resetDay)
    return null
  const next = nextTrafficResetAt(spec.resetDay, spec.resetTz, nowMs)
  if (next === null)
    return null
  const zone = spec.resetTz || 'UTC'
  let { year, month } = zonedParts(nowMs, zone)
  for (let i = 0; i < 3; i++) {
    const start = actualResetDate(year, month, spec.resetDay, zone)
    if (start <= nowMs)
      return (nowMs - start) / (next - start) * 100
    month -= 1
    if (month < 1) {
      month = 12
      year -= 1
    }
  }
  return null
}

function sgtDay(ms: number): number {
  return Math.floor((ms + SGT_OFFSET_MS) / DAY_MS)
}

/** 「N 天后重置」，按新加坡时间的自然日数；没配置重置日返回空串。 */
export function trafficResetText(spec: NodeSpec | undefined, nowMs: number): string {
  if (!spec?.resetDay)
    return ''
  const next = nextTrafficResetAt(spec.resetDay, spec.resetTz, nowMs)
  if (next === null)
    return ''
  const days = sgtDay(next) - sgtDay(nowMs)
  if (days <= 0)
    return '今天重置'
  if (days === 1)
    return '明天重置'
  return `${days} 天后重置`
}
