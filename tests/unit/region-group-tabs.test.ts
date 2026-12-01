import { describe, expect, test } from 'bun:test'
import { buildRegionGroupTabs } from '../../src/utils/regionGroupTabs'

describe('buildRegionGroupTabs', () => {
  test('全部节点 comes first without a flag, then groups in the given order', () => {
    const tabs = buildRegionGroupTabs(['日本', '台湾'], [
      { region: '🇯🇵', groups: ['日本'] },
      { region: '🇹🇼', groups: ['台湾'] },
    ])
    expect(tabs).toEqual([
      { name: 'all', label: '全部节点', image: null },
      { name: '日本', label: '日本', image: '/images/flags/JP.svg' },
      { name: '台湾', label: '台湾', image: '/images/flags/TW.svg' },
    ])
  })

  test('a group takes the flag most of its nodes carry', () => {
    const tabs = buildRegionGroupTabs(['香港'], [
      { region: '🇭🇰', groups: ['香港'] },
      { region: '🇭🇰', groups: ['香港'] },
      { region: '🇯🇵', groups: ['香港'] },
      { region: '🇯🇵', groups: ['日本'] },
      { region: '🇯🇵', groups: ['日本'] },
    ])
    expect(tabs[1]?.image).toBe('/images/flags/HK.svg')
  })

  test('a group without a known region gets no flag', () => {
    const tabs = buildRegionGroupTabs(['测试', '空'], [
      { region: '', groups: ['测试'] },
      { region: 'not-a-flag', groups: ['测试'] },
    ])
    expect(tabs[1]?.image).toBeNull()
    expect(tabs[2]?.image).toBeNull()
  })
})
