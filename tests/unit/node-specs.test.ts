import { describe, expect, test } from 'bun:test'
import {
  formatMemoryUsed,
  formatNominalSize,
  nextTrafficResetAt,
  nominalDiskText,
  nominalMemoryText,
  parseNodeSpecs,
  trafficCyclePercent,
  trafficResetText,
} from '../../src/utils/nodeSpecs'

const MiB = 1024 ** 2
const GiB = 1024 ** 3

function sgt(iso: string): number {
  return Date.parse(`${iso}+08:00`)
}

describe('parseNodeSpecs', () => {
  test('reads nominal memory/disk (GB), reset day and timezone', () => {
    const raw = JSON.stringify({
      a: { memGB: 2, diskGB: 20, resetDay: 10, resetTz: 'Asia/Shanghai' },
      b: { memGB: 0.5, diskGB: 10 },
    })
    expect(parseNodeSpecs(raw)).toEqual({
      a: { memGB: 2, diskGB: 20, resetDay: 10, resetTz: 'Asia/Shanghai' },
      b: { memGB: 0.5, diskGB: 10 },
    })
  })

  test('drops bad fields and prototype keys', () => {
    const parsed = parseNodeSpecs(JSON.parse('{"__proto__":{"memGB":1},"x":{"memGB":-1,"diskGB":"20","resetDay":32,"resetTz":5},"y":"bad"}'))
    expect(parsed).toEqual({ x: {} })
    expect(parseNodeSpecs('nope')).toEqual({})
  })
})

describe('nominal sizes', () => {
  test('format: below 1 GB as MB, GB with at most one decimal, TB from 1024 GB', () => {
    expect(formatNominalSize(0.5)).toBe('512 MB')
    expect(formatNominalSize(1)).toBe('1 GB')
    expect(formatNominalSize(17.5)).toBe('17.5 GB')
    expect(formatNominalSize(100)).toBe('100 GB')
    expect(formatNominalSize(2048)).toBe('2 TB')
  })

  test('configured value wins over the reported total', () => {
    expect(nominalMemoryText({ memGB: 2 }, 1.92 * GiB)).toBe('2 GB')
    expect(nominalDiskText({ diskGB: 100 }, 94.9 * GiB)).toBe('100 GB')
  })

  test('without config: round the reported total up (memory to GB or 128 MB steps, disk to whole GB)', () => {
    expect(nominalMemoryText(undefined, 13.56 * GiB)).toBe('14 GB')
    expect(nominalMemoryText(undefined, 0.45 * GiB)).toBe('512 MB')
    expect(nominalMemoryText(undefined, 0.93 * GiB)).toBe('1 GB')
    expect(nominalDiskText(undefined, 19.58 * GiB)).toBe('20 GB')
    expect(nominalMemoryText(undefined, 0)).toBe('-')
  })

  test('memory used: whole MB below 1 GB, otherwise the normal formatter', () => {
    const fmt = (b: number) => `${(b / GiB).toFixed(1)} GB`
    expect(formatMemoryUsed(452.7 * MiB, fmt)).toBe('453 MB')
    expect(formatMemoryUsed(1.24 * GiB, fmt)).toBe('1.2 GB')
  })
})

describe('nextTrafficResetAt (mirrors komari-agent --month-rotate)', () => {
  test('next reset is local midnight of the reset day in the host timezone', () => {
    // 新加坡 11-29 13:00，主机在上海、10 号重置 → 12-10 00:00 上海 = 12-10 00:00 新加坡
    expect(nextTrafficResetAt(10, 'Asia/Shanghai', sgt('2026-11-29T13:00:00'))).toBe(sgt('2026-12-10T00:00:00'))
    // UTC 主机 1 号重置 → 12-01 00:00 UTC = 12-01 08:00 新加坡
    expect(nextTrafficResetAt(1, 'Etc/UTC', sgt('2026-11-29T13:00:00'))).toBe(Date.parse('2026-12-01T00:00:00Z'))
    // 多伦多冬令时 UTC-5
    expect(nextTrafficResetAt(1, 'America/Toronto', sgt('2026-11-29T13:00:00'))).toBe(Date.parse('2026-12-01T05:00:00Z'))
  })

  test('on the reset day after midnight the next one is next month', () => {
    expect(nextTrafficResetAt(29, 'Asia/Shanghai', sgt('2026-11-29T00:00:00'))).toBe(sgt('2026-12-29T00:00:00'))
    expect(nextTrafficResetAt(29, 'Asia/Shanghai', sgt('2026-11-28T23:59:00'))).toBe(sgt('2026-11-29T00:00:00'))
  })

  test('a day the month lacks rolls to the 1st of the next month, like the agent', () => {
    // 2027-02 没有 30 号 → 2027-03-01；之后才是 2027-03-30
    expect(nextTrafficResetAt(30, 'Asia/Hong_Kong', sgt('2027-01-31T12:00:00'))).toBe(sgt('2027-03-01T00:00:00'))
    expect(nextTrafficResetAt(30, 'Asia/Hong_Kong', sgt('2027-03-01T12:00:00'))).toBe(sgt('2027-03-30T00:00:00'))
  })

  test('bad timezone falls back to UTC; bad day → null', () => {
    expect(nextTrafficResetAt(1, 'Not/AZone', sgt('2026-11-29T13:00:00'))).toBe(Date.parse('2026-12-01T00:00:00Z'))
    expect(nextTrafficResetAt(0, 'Etc/UTC', Date.now())).toBeNull()
  })
})

describe('trafficResetText', () => {
  test('counts SGT calendar days', () => {
    const now = sgt('2026-11-29T13:00:00')
    expect(trafficResetText({ resetDay: 10, resetTz: 'Asia/Shanghai' }, now)).toBe('11 天后重置')
    expect(trafficResetText({ resetDay: 1, resetTz: 'America/Toronto' }, now)).toBe('2 天后重置')
    expect(trafficResetText({ resetDay: 30, resetTz: 'Asia/Hong_Kong' }, sgt('2026-11-29T20:00:00'))).toBe('明天重置')
    expect(trafficResetText({ resetDay: 1, resetTz: 'Etc/UTC' }, sgt('2026-12-01T03:00:00'))).toBe('今天重置')
    expect(trafficResetText(undefined, now)).toBe('')
  })
})

describe('trafficCyclePercent', () => {
  test('share of the current cycle that has passed, host-local midnight to midnight', () => {
    // 12-10 → 01-10 共 31 天；过了 15.5 天就是一半
    expect(trafficCyclePercent({ resetDay: 10, resetTz: 'Asia/Shanghai' }, sgt('2026-12-25T12:00:00'))).toBeCloseTo(50, 6)
    // 重置那一刻归零，前一分钟接近 100
    expect(trafficCyclePercent({ resetDay: 10, resetTz: 'Asia/Shanghai' }, sgt('2026-12-10T00:00:00'))).toBe(0)
    expect(trafficCyclePercent({ resetDay: 10, resetTz: 'Asia/Shanghai' }, sgt('2026-12-09T23:59:00'))).toBeGreaterThan(99.9)
    // 纽约 6 号 0 点 = 新加坡 6 号 13 点：之前还算上个周期
    expect(trafficCyclePercent({ resetDay: 6, resetTz: 'America/New_York' }, sgt('2027-01-06T12:59:00'))).toBeGreaterThan(99.9)
    expect(trafficCyclePercent({ resetDay: 6, resetTz: 'America/New_York' }, sgt('2027-01-06T13:00:00'))).toBe(0)
  })

  test('a day the month lacks rolls to the 1st, like the agent', () => {
    // 30 号重置：01-30 → 03-01（30 天）→ 03-30（29 天）
    const spec = { resetDay: 30, resetTz: 'Asia/Hong_Kong' }
    expect(trafficCyclePercent(spec, sgt('2027-02-14T00:00:00'))).toBeCloseTo(50, 6)
    expect(trafficCyclePercent(spec, sgt('2027-03-01T00:00:00'))).toBe(0)
    expect(trafficCyclePercent(spec, sgt('2027-03-15T12:00:00'))).toBeCloseTo(50, 6)
  })

  test('no reset day → null', () => {
    expect(trafficCyclePercent(undefined, Date.now())).toBeNull()
    expect(trafficCyclePercent({ memGB: 1 }, Date.now())).toBeNull()
    expect(trafficCyclePercent({ resetDay: 10 }, Number.NaN)).toBeNull()
  })
})
