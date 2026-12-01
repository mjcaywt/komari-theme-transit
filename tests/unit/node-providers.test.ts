import { describe, expect, test } from 'bun:test'
import { buildProviderTabs, filterNodesByProvider, parseNodeProviders } from '../../src/utils/nodeProviders'

const raw = JSON.stringify([
  { name: '甲骨文', icon: '/themes/user-assets/providers/oracle.png', members: ['a', 'b', 'a'] },
  { name: 'Po0', icon: 'https://example.com/po0.svg', members: ['c'] },
  { name: '空的', members: [] },
  { name: '甲骨文', members: ['z'] },
  { name: 'all', members: ['a'] },
  { name: '坏图标', icon: 'javascript:alert(1)', members: ['d'] },
  { name: '协议相对', icon: '//evil.example/x.png', members: ['e'] },
  'junk',
])

describe('parseNodeProviders', () => {
  test('keeps valid providers in order, dedupes members, drops empty/duplicate/reserved names', () => {
    const providers = parseNodeProviders(raw)
    expect(providers.map(p => p.name)).toEqual(['甲骨文', 'Po0', '坏图标', '协议相对'])
    expect(providers[0]?.members).toEqual(['a', 'b'])
  })

  test('only site paths and https icons are allowed', () => {
    const providers = parseNodeProviders(raw)
    expect(providers[0]?.icon).toBe('/themes/user-assets/providers/oracle.png')
    expect(providers[1]?.icon).toBe('https://example.com/po0.svg')
    expect(providers[2]?.icon).toBeNull()
    expect(providers[3]?.icon).toBeNull()
  })

  test('bad input gives no providers', () => {
    expect(parseNodeProviders('not json')).toEqual([])
    expect(parseNodeProviders('{}')).toEqual([])
    expect(parseNodeProviders(undefined)).toEqual([])
  })
})

describe('buildProviderTabs', () => {
  test('全部服务商 first, then only providers with a node present', () => {
    const tabs = buildProviderTabs(parseNodeProviders(raw), ['b', 'd'])
    expect(tabs.map(t => t.name)).toEqual(['all', '甲骨文', '坏图标'])
    expect(tabs[0]).toEqual({ name: 'all', label: '全部服务商', image: null })
    expect(tabs[1]?.image).toBe('/themes/user-assets/providers/oracle.png')
  })
})

describe('filterNodesByProvider', () => {
  const nodes = [{ uuid: 'a' }, { uuid: 'b' }, { uuid: 'c' }]
  const providers = parseNodeProviders(raw)
  test('all keeps every node', () => {
    expect(filterNodesByProvider(nodes, providers, 'all')).toEqual(nodes)
  })
  test('a provider keeps only its members', () => {
    expect(filterNodesByProvider(nodes, providers, '甲骨文').map(n => n.uuid)).toEqual(['a', 'b'])
  })
  test('an unknown provider keeps every node', () => {
    expect(filterNodesByProvider(nodes, providers, '不存在')).toEqual(nodes)
  })
})
