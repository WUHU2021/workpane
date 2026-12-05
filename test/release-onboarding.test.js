import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, expect } from '@playwright/test'

test(
  'fresh browser instance distinguishes empty and filtered lists and runs the local quote sample',
  { timeout: 35000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'workpane-release-empty-'))
    const portProbe = createServer().listen(0, '127.0.0.1')
    await once(portProbe, 'listening')
    const origin = 'http://127.0.0.1:' + portProbe.address().port
    const released = once(portProbe, 'close')
    portProbe.close()
    await released
    const child = spawn(process.execPath, ['scripts/local-install.mjs', 'server'], {
      env: {
        PATH: process.env.PATH,
        WORKPANE_DATA_DIR: dir,
        WORKPANE_LOCAL_ORIGIN: origin,
        WORKPANE_PUSH_DISABLED: 'true',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const exit = once(child, 'exit')
    t.after(async () => {
      child.kill()
      await exit
      await rm(dir, { recursive: true, force: true })
    })
    await Promise.race([
      new Promise((resolve) =>
        child.stdout.on('data', (chunk) => {
          if (chunk.includes('Workpane ready')) {
            resolve()
          }
        }),
      ),
      exit.then(() => {
        throw new Error('Could not start the browser instance')
      }),
    ])

    const browser = await chromium.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.addInitScript(() => localStorage.setItem('workpane.language', 'en-US'))
    await page.goto(origin)
    await page.getByRole('link', { name: /Try the quote comparison/ }).click()
    await expect(page.getByText('Choose Corner Print for Friday pickup')).toBeVisible()
    const budget = page.getByRole('textbox', { name: 'Budget' })
    await budget.fill('150')
    await expect(page.getByText('No on-time quote fits the budget')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
    await page.reload()
    await expect(budget).toHaveValue('200')
    await page.getByRole('link', { name: 'Back to Home' }).click()
    await page.getByRole('link', { name: 'Browse All' }).click()
    await expect(page.getByText('No workspaces yet')).toBeVisible()
    await page.getByRole('textbox', { name: 'Search workspace' }).fill('no match')
    await expect(page.getByText('No matching workspace')).toBeVisible()
    assert.deepEqual(await (await fetch(origin + '/api/workspaces')).json(), [])
  },
)
