import type { NodeData } from '@/stores/nodes'

export type NodeCardPanelMode
  = | 'auto'
    | 'carrier'
    | 'ping'
    | 'system'
    | 'traffic'
    | 'storage'
    | 'gpu'
    | 'compact'

export type NodeCardPanelDefaultMode = Exclude<NodeCardPanelMode, 'ping'>

/** A ping row measured by another node toward this one (e.g. a NAT box whose own probes are answered locally). */
export interface PingRowSource {
  /** uuid of the node that runs the task */
  node: string
  /** row label shown instead of the task name */
  label?: string
}

export type CarrierLossKey = 'telecom' | 'mobile' | 'unicom'

export interface NodeCardPanelConfig {
  mode: NodeCardPanelMode
  pingTasks?: string[]
  /** task name → which node's records hold it; tasks not listed are read from the card's own node */
  pingFrom?: Record<string, PingRowSource>
  /** 这些运营商的丢包不参与告警（数值照常显示，延迟和其他告警不变） */
  ignoreCarrierLoss?: CarrierLossKey[]
}

export type NodeCardPanelConfigs = Record<string, NodeCardPanelConfig>

export const NODE_CARD_PANEL_OPTIONS: ReadonlyArray<{ value: NodeCardPanelMode, label: string }> = [
  { value: 'auto', label: '自动选择' },
  { value: 'carrier', label: '三网质量' },
  { value: 'ping', label: '自定义 Ping' },
  { value: 'system', label: '系统状态' },
  { value: 'traffic', label: '流量状态' },
  { value: 'storage', label: '存储状态' },
  { value: 'gpu', label: 'GPU 状态' },
  { value: 'compact', label: '精简信息' },
]

const PANEL_MODES = new Set<NodeCardPanelMode>(NODE_CARD_PANEL_OPTIONS.map(option => option.value))
const MAX_NODE_PANEL_CONFIGS = 5_000
const MAX_PING_TASKS = 3
const MAX_TASK_NAME_LENGTH = 160
const MAX_PING_LABEL_LENGTH = 12
const MAX_NODE_ID_LENGTH = 64
const STORAGE_ROLE_PATTERN = /storage|backup|archive|nas|存储|备份|归档/
const UNSAFE_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function isNodeCardPanelMode(value: unknown): value is NodeCardPanelMode {
  return typeof value === 'string' && PANEL_MODES.has(value as NodeCardPanelMode)
}

export function isNodeCardPanelDefaultMode(value: unknown): value is NodeCardPanelDefaultMode {
  return isNodeCardPanelMode(value) && value !== 'ping'
}

function normalizePingTasks(value: unknown): string[] {
  if (!Array.isArray(value))
    return []
  return [...new Set(value
    .filter((task): task is string => typeof task === 'string')
    .map(task => task.trim())
    .filter(task => task.length > 0 && task.length <= MAX_TASK_NAME_LENGTH))]
    .slice(0, MAX_PING_TASKS)
}

function normalizePingFrom(value: unknown, pingTasks: string[]): Record<string, PingRowSource> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const result: Record<string, PingRowSource> = {}
  for (const task of pingTasks) {
    if (!Object.hasOwn(value, task))
      continue
    const raw = (value as Record<string, unknown>)[task]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      continue
    const item = raw as Record<string, unknown>
    const node = typeof item.node === 'string' ? item.node.trim() : ''
    if (!node || node.length > MAX_NODE_ID_LENGTH || UNSAFE_CONFIG_KEYS.has(node))
      continue
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, MAX_PING_LABEL_LENGTH) : ''
    result[task] = label ? { node, label } : { node }
  }
  return Object.keys(result).length ? result : undefined
}

function buildConfig(mode: NodeCardPanelMode, rawPingTasks: unknown, rawPingFrom: unknown): NodeCardPanelConfig {
  const pingTasks = normalizePingTasks(rawPingTasks)
  if (!pingTasks.length)
    return { mode }
  const pingFrom = normalizePingFrom(rawPingFrom, pingTasks)
  return pingFrom ? { mode, pingTasks, pingFrom } : { mode, pingTasks }
}

/** Which node's ping records hold a row's task, and the label to show for it. */
export function resolvePingRowSource(config: NodeCardPanelConfig, taskName: string, ownNodeUuid: string): { node: string, label: string } {
  const source = config.pingFrom?.[taskName]
  return { node: source?.node ?? ownNodeUuid, label: source?.label ?? taskName }
}

function readNodeCardPanelMap(value: unknown): Record<string, unknown> | null {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) as unknown : value
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return null
    return parsed as Record<string, unknown>
  }
  catch {
    return null
  }
}

export function parseNodeCardPanelConfigs(value: unknown): NodeCardPanelConfigs {
  const parsed = readNodeCardPanelMap(value)
  if (!parsed)
    return {}

  const result: NodeCardPanelConfigs = {}
  for (const [uuid, raw] of Object.entries(parsed).slice(0, MAX_NODE_PANEL_CONFIGS)) {
    if (!uuid.trim() || UNSAFE_CONFIG_KEYS.has(uuid) || !raw || typeof raw !== 'object' || Array.isArray(raw))
      continue
    const source = raw as Record<string, unknown>
    if (!isNodeCardPanelMode(source.mode))
      continue
    const config = buildConfig(source.mode, source.pingTasks, source.pingFrom)
    const ignored = source.ignoreCarrierLoss
    if (Array.isArray(ignored)) {
      const carriers = (['telecom', 'mobile', 'unicom'] as const).filter(key => ignored.includes(key))
      if (carriers.length)
        config.ignoreCarrierLoss = carriers
    }
    result[uuid] = config
  }
  return result
}

/**
 * 在服务端原图上做增量修改：能识别的 UUID 走规范化，无法识别的条目原样保留。
 * 保存路径如果先 parse 再整表写回，新版本存下来的未知 mode 会被旧版本一次抹掉。
 */
function overlayNodeCardPanelConfig(raw: unknown, next: NodeCardPanelConfig): Record<string, unknown> {
  const base = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {}
  base.mode = next.mode
  if (next.pingTasks?.length)
    base.pingTasks = next.pingTasks
  else
    delete base.pingTasks
  return base
}

export function mergeNodeCardPanelConfigs(
  raw: unknown,
  apply: (current: NodeCardPanelConfigs) => NodeCardPanelConfigs,
): Record<string, unknown> {
  const rawMap = readNodeCardPanelMap(raw) ?? {}
  const current = parseNodeCardPanelConfigs(rawMap)
  const next = apply(current)
  const merged: Record<string, unknown> = {}

  for (const [uuid, value] of Object.entries(rawMap)) {
    if (!uuid.trim() || UNSAFE_CONFIG_KEYS.has(uuid))
      continue
    if (Object.hasOwn(current, uuid) && !Object.hasOwn(next, uuid))
      continue
    merged[uuid] = Object.hasOwn(next, uuid) ? overlayNodeCardPanelConfig(value, next[uuid]!) : value
  }
  for (const [uuid, config] of Object.entries(next)) {
    if (!Object.hasOwn(merged, uuid))
      merged[uuid] = config
  }
  return merged
}

export function serializeNodeCardPanelConfigs(configs: NodeCardPanelConfigs): string {
  return JSON.stringify(configs)
}

export function updateNodeCardPanelConfig(
  configs: NodeCardPanelConfigs,
  uuid: string,
  config?: NodeCardPanelConfig,
): NodeCardPanelConfigs {
  const next = { ...configs }
  if (!uuid.trim() || UNSAFE_CONFIG_KEYS.has(uuid))
    return next
  if (!config) {
    delete next[uuid]
    return next
  }

  next[uuid] = buildConfig(config.mode, config.pingTasks, config.pingFrom)
  return next
}

function hasStorageRole(node: NodeData): boolean {
  const searchable = [node.name, node.tags, node.public_remark, ...node.groups].join(' ').toLowerCase()
  return STORAGE_ROLE_PATTERN.test(searchable)
}

export function resolveNodeCardPanelMode(
  node: NodeData,
  config: NodeCardPanelConfig,
  carrierTasksAvailable: boolean,
  carrierTasksLoading = false,
): Exclude<NodeCardPanelMode, 'auto'> {
  if (config.mode !== 'auto')
    return config.mode
  if (node.gpu > 0 || Boolean(node.gpu_name?.trim()))
    return 'gpu'
  if (config.pingTasks?.length)
    return 'ping'
  if (carrierTasksAvailable || carrierTasksLoading)
    return 'carrier'
  if (node.traffic_limit > 0)
    return 'traffic'
  if (hasStorageRole(node))
    return 'storage'
  return 'system'
}

export function nodeCardPanelModeLabel(mode: NodeCardPanelMode): string {
  return NODE_CARD_PANEL_OPTIONS.find(option => option.value === mode)?.label ?? '三网质量'
}
