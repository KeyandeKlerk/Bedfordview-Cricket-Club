import { describe, it, expect, vi } from 'vitest'

async function freshTab() {
  vi.resetModules() // each import gets its own TAB_ID, like a separate browser tab
  return (await import('../tabGuard')).watchDuplicateTab
}
const tick = () => new Promise((r) => setTimeout(r, 30))

describe('watchDuplicateTab', () => {
  it('the later tab holding the same session id is told it is the duplicate; the first is not', async () => {
    const tabA = await freshTab()
    const tabB = await freshTab()
    const aDup = vi.fn()
    const bDup = vi.fn()
    const stopA = tabA('m1', () => 'sid-1', aDup)
    await tick()
    const stopB = tabB('m1', () => 'sid-1', bDup)
    await tick()
    expect(bDup).toHaveBeenCalledTimes(1)
    expect(aDup).not.toHaveBeenCalled()
    stopA(); stopB()
  })

  it('different session ids or different matches are not duplicates', async () => {
    const tabA = await freshTab()
    const tabB = await freshTab()
    const tabC = await freshTab()
    const b = vi.fn()
    const c = vi.fn()
    const stopA = tabA('m1', () => 'sid-1', vi.fn())
    const stopB = tabB('m1', () => 'sid-2', b)
    const stopC = tabC('m2', () => 'sid-1', c)
    await tick()
    expect(b).not.toHaveBeenCalled()
    expect(c).not.toHaveBeenCalled()
    stopA(); stopB(); stopC()
  })

  it('a tab never reacts to its own messages (StrictMode double mount in one tab)', async () => {
    const tab = await freshTab()
    const dup = vi.fn()
    const stop1 = tab('m1', () => 'sid-1', dup)
    const stop2 = tab('m1', () => 'sid-1', dup)
    await tick()
    expect(dup).not.toHaveBeenCalled()
    stop1(); stop2()
  })
})
