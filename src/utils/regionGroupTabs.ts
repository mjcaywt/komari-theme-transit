import { getRegionCode } from '@/utils/regionHelper'

export interface RegionGroupTab {
  name: string
  label: string
  /** /images/flags/<code>.svg, or null (全部节点, or a group without a known region). */
  image: string | null
}

interface GroupedNode {
  region?: string | null
  groups: string[]
}

/** Home-page region tabs: 全部节点 first, then every group with the flag most of its nodes carry. */
export function buildRegionGroupTabs(groups: string[], nodes: GroupedNode[]): RegionGroupTab[] {
  return [
    { name: 'all', label: '全部节点', image: null },
    ...groups.map((group) => {
      const code = dominantFlagCode(nodes.filter(node => node.groups.includes(group)))
      return { name: group, label: group, image: code ? `/images/flags/${code}.svg` : null }
    }),
  ]
}

function dominantFlagCode(nodes: GroupedNode[]): string | null {
  const counts = new Map<string, number>()
  for (const node of nodes) {
    const region = node.region?.trim()
    if (!region)
      continue
    const code = getRegionCode(region)
    // getRegionCode returns its input unchanged for an unknown region
    if (!/^[A-Z]{2}$/.test(code))
      continue
    counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [code, count] of counts) {
    if (count > bestCount) {
      best = code
      bestCount = count
    }
  }
  return best
}
