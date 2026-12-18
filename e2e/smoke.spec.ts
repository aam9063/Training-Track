import { expect, test } from '@playwright/test'

test('landing renders its main heading', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1').first()).toContainText('Entrena con datos')
  await expect(page).toHaveTitle(/running|TrainingTrack/i)
})
