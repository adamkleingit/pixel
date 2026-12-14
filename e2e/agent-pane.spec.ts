import { expect, test } from '@playwright/test'
import { AGENT_URL } from './fixtures'

test.describe('agent pane', () => {
  test('opens pane, disables send when busy, streams when idle', async ({ page }) => {
    await page.goto('/')

    const agentBtn = page.locator('[data-pixel-tour="agent"]')
    await expect(agentBtn).toBeVisible({ timeout: 15_000 })
    await agentBtn.click()

    const pane = page.locator('[aria-label="Pixel agent pane"]')
    await expect(pane).toBeVisible()

    const input = pane.getByLabel('Message the agent')
    const send = pane.getByRole('button', { name: 'Send' })
    await expect(input).toBeEnabled({ timeout: 10_000 })

    // Force agent busy — composer should disable.
    await page.request.get(`${AGENT_URL}/__set-status?status=busy`)
    await expect(pane.locator('.pixel-agent-status')).toContainText(/busy/i, { timeout: 5_000 })
    await expect(input).toBeDisabled()
    await expect(send).toBeDisabled()

    await page.request.get(`${AGENT_URL}/__set-status?status=idle`)
    await expect(pane.locator('.pixel-agent-status')).toContainText(/idle/i, { timeout: 5_000 })
    await expect(input).toBeEnabled()

    await input.fill('hello from e2e')
    await send.click()
    await expect(pane.locator('.pixel-agent-msg.role-assistant')).toContainText(/Echo: hello from e2e/, {
      timeout: 10_000,
    })
  })

  test('shows disconnect copy control when agent is unreachable', async ({ page }) => {
    // Closed port — WebSocket never opens; provider keeps agentDown=true.
    await page.goto('/?agentUrl=http://127.0.0.1:9')
    const banner = page.locator('[data-pixel-tour="disconnect-banner"]')
    await expect(banner).toBeVisible({ timeout: 15_000 })
    await expect(banner).toContainText(/agent unreachable/i)
    await expect(page.getByRole('button', { name: /Copy|Copied/ })).toBeVisible()
  })
})
