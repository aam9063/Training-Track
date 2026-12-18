import { expect, test } from '@playwright/test'

test('landing renders its main heading and account actions', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1').first()).toHaveText('Tu entrenador cabe en un chat.')
  await expect(page).toHaveTitle(/^Tu entrenador cabe en un chat \| Training ?Track$/)
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/register')
  await expect(main.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', '/login')
})

test('legacy athlete paths need a session and land on the login screen', async ({ page }) => {
  await page.goto('/athlete/dashboard')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra en TrainingTrack')
})

test('unknown paths render the not found page', async ({ page }) => {
  await page.goto('/no-existe')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esta página no existe')
})
