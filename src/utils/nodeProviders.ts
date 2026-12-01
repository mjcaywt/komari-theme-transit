/**
 * 按服务商分组（主题设置 `nodeProviders`，JSON 字符串或数组）：
 *   [{ name: '甲骨文', icon: '/themes/user-assets/providers/oracle.png', members: [uuid...] }]
 * 首页地区栏下面多一行服务商筛选，按数组顺序排；icon 是站内路径（/...）或 https 地址。
 */

export interface NodeProvider {
  name: string
  icon: string | null
  members: string[]
}

export interface ProviderTab {
  name: string
  label: string
  image: string | null
}

export const ALL_PROVIDERS = 'all'
const MAX_PROVIDERS = 100
const MAX_MEMBERS = 200

function safeIcon(value: unknown): string | null {
  if (typeof value !== 'string')
    return null
  const icon = value.trim()
  if ((icon.startsWith('/') && !icon.startsWith('//')) || icon.startsWith('https://'))
    return icon.slice(0, 300)
  return null
}

export function parseNodeProviders(value: unknown): NodeProvider[] {
  let parsed: unknown = value
  try {
    if (typeof value === 'string')
      parsed = JSON.parse(value)
  }
  catch {
    return []
  }
  if (!Array.isArray(parsed))
    return []
  const providers: NodeProvider[] = []
  const seen = new Set<string>()
  for (const raw of parsed.slice(0, MAX_PROVIDERS)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      continue
    const item = raw as Record<string, unknown>
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 40) : ''
    // 'all' is the 全部服务商 tab
    if (!name || name === ALL_PROVIDERS || seen.has(name))
      continue
    const members = Array.isArray(item.members)
      ? [...new Set(item.members.filter((m): m is string => typeof m === 'string' && m.trim() !== ''))].slice(0, MAX_MEMBERS)
      : []
    if (members.length === 0)
      continue
    seen.add(name)
    providers.push({ name, icon: safeIcon(item.icon), members })
  }
  return providers
}

/** 全部服务商 first, then every provider that has at least one of the given nodes. */
export function buildProviderTabs(providers: NodeProvider[], nodeUuids: string[]): ProviderTab[] {
  const present = new Set(nodeUuids)
  return [
    { name: ALL_PROVIDERS, label: '全部服务商', image: null },
    ...providers
      .filter(provider => provider.members.some(uuid => present.has(uuid)))
      .map(provider => ({ name: provider.name, label: provider.name, image: provider.icon })),
  ]
}

/** Nodes of the selected provider; 'all' or an unknown name keeps every node. */
export function filterNodesByProvider<T extends { uuid: string }>(nodes: T[], providers: NodeProvider[], selected: string): T[] {
  if (selected === ALL_PROVIDERS)
    return nodes
  const provider = providers.find(item => item.name === selected)
  if (!provider)
    return nodes
  const members = new Set(provider.members)
  return nodes.filter(node => members.has(node.uuid))
}
