import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'

const origin = 'http://workpane-preview.invalid'
const path = '/experience-preview/capture'
const csp =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'"
const types = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
}
export class CaptureFailure extends Error {
  constructor(status, code, message, path = '$', remedy) {
    super(message)
    Object.assign(this, { status, code, path, remedy })
  }
}
export function experienceCaptureRenderer(
  dist,
  {
    launch = () =>
      chromium.launch({ timeout: 5000, args: ['--host-resolver-rules=MAP * ~NOTFOUND'] }),
  } = {},
) {
  let promise
  let active = 0
  const browser = () =>
    (promise ??= launch()
      .then((instance) => {
        instance.on('disconnected', () => {
          promise = undefined
        })
        return instance
      })
      .catch((error) => {
        promise = undefined
        throw error
      }))
  return {
    async render({ document, input, resources = [] }) {
      if (active >= 2) {
        throw new CaptureFailure(429, 'PREVIEW_BUSY', 'Preview is busy.')
      }
      active++
      let context
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        context?.close().catch(() => {})
      }, 14500)
      try {
        const instance = await browser()
        context = await instance.newContext({
          viewport: { width: input.width, height: input.height },
          deviceScaleFactor: 1,
          isMobile: input.width < 600,
          hasTouch: input.width < 600,
          locale: input.locale,
          colorScheme: input.theme,
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        })
        const assets = new Map(resources.map((resource) => [resource.path, resource]))
        let blockedRequests = 0
        await context.route('**/*', async (route) => {
          const req = route.request()
          const url = new URL(req.url())
          if (url.origin !== origin || req.method() !== 'GET') {
            blockedRequests++
            return route.abort()
          }
          if (url.pathname === '/api' + path) {
            return route.fulfill({ json: document })
          }
          if (url.pathname === path) {
            return route.fulfill({
              body: await readFile(join(dist, 'index.html')),
              contentType: 'text/html',
              headers: { 'Content-Security-Policy': csp },
            })
          }
          const asset = assets.get(url.pathname)
          if (asset) {
            return route.fulfill({
              body: Buffer.from(asset.data, 'base64'),
              contentType: asset.mimeType,
            })
          }
          if (
            !/^\/(?:appearance\.js|manifest\.webmanifest|workpane-180\.png|static\/[\w.-]+\.(?:js|css|woff2|wasm))$/.test(
              url.pathname,
            )
          ) {
            blockedRequests++
            return route.abort()
          }
          try {
            return route.fulfill({
              body: await readFile(join(dist, url.pathname.slice(1))),
              contentType: types[extname(url.pathname)],
            })
          } catch {
            return route.abort()
          }
        })
        const page = await context.newPage()
        page.setDefaultTimeout(3200)
        await page.addInitScript(({ palette, theme }) => {
          localStorage.setItem('workpane.appearance.palette', palette)
          localStorage.setItem('workpane.appearance.mode', theme)
        }, input)
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message.slice(0, 300)))
        await page.goto(origin + path, { waitUntil: 'load', timeout: 5000 })
        await page.locator('.experience-document').first().waitFor()
        await calculationsSettled(page)
        await page.evaluate(() => document.fonts.ready)
        const captures = [await frame(page, input, 'initial')]
        const applied = []
        const calculationSteps = []
        for (const [index, action] of input.actions.entries()) {
          try {
            const wrapper = page
              .locator('[data-experience-id=' + JSON.stringify(action.target) + ']')
              .filter({ visible: true })
              .first()
            await wrapper.waitFor({ state: 'visible' })
            if (action.type === 'click') {
              const direct = await wrapper.evaluate((el) =>
                el.matches('button,a,summary,[role="tab"],[role="button"]'),
              )
              await (
                direct
                  ? wrapper
                  : wrapper
                      .locator('button,a,summary,[role="tab"],[role="button"]')
                      .filter({ visible: true })
                      .first()
              ).click()
            } else {
              const selector =
                'input:not([type=hidden]),select,textarea,[role=combobox],[role=checkbox],[role=slider],[role=radio]'
              const isInput = await wrapper.evaluate((el, s) => el.matches(s), selector)
              const control = isInput
                ? wrapper
                : wrapper.locator(selector).filter({ visible: true }).first()
              if (action.type === 'fill') {
                await control.fill(action.value)
                await control.blur()
              } else if (action.type === 'select') {
                if (await control.evaluate((el) => el.tagName === 'SELECT')) {
                  await control.selectOption(action.value)
                } else {
                  const options = JSON.parse(
                    (await wrapper.getAttribute('data-experience-options')) || '[]',
                  )
                  const choice = options.find(
                    (option) =>
                      (typeof option === 'string' ? option : option.value) === action.value,
                  )
                  if (!choice) {
                    throw Error('Unknown option value')
                  }
                  const label = typeof choice === 'string' ? choice : choice.label
                  const radio = wrapper.getByRole('radio').nth(options.indexOf(choice))
                  if (await radio.count()) {
                    await radio.click()
                  } else if (await wrapper.getByRole('combobox').count()) {
                    await wrapper.getByRole('combobox').click()
                    await page.getByRole('option', { name: label, exact: true }).click()
                  } else {
                    await wrapper.getByRole('button', { name: label, exact: true }).click()
                  }
                }
              } else if (action.type === 'slide') {
                const slider = (await wrapper.evaluate((el) =>
                  el.matches('input[type=range],[role=slider]'),
                ))
                  ? wrapper
                  : wrapper.getByRole('slider').first()
                const bounds = await slider.evaluate((el) => ({
                  min: Number(el.getAttribute('aria-valuemin') ?? el.min),
                  max: Number(el.getAttribute('aria-valuemax') ?? el.max),
                  step: Number(
                    el.getAttribute('step') ||
                      el.closest('[data-experience-step]')?.dataset.experienceStep ||
                      1,
                  ),
                }))
                const steps = (action.value - bounds.min) / bounds.step
                if (
                  action.value < bounds.min ||
                  action.value > bounds.max ||
                  Math.abs(steps - Math.round(steps)) > 1e-7
                ) {
                  throw Error('Slider value outside declared range or step')
                }
                await slider.scrollIntoViewIfNeeded()
                const box = await slider.boundingBox()
                const ratio = (action.value - bounds.min) / (bounds.max - bounds.min)
                await slider.click({
                  position: { x: 10 + ratio * (box.width - 20), y: box.height / 2 },
                })
                const at = Number(
                  (await slider.getAttribute('aria-valuenow')) ?? (await slider.inputValue()),
                )
                const correction = Math.round((action.value - at) / bounds.step)
                if (Math.abs(correction) > 20) {
                  throw Error('Slider precision needs a narrower range for this viewport')
                }
                for (let n = 0; n < Math.abs(correction); n++) {
                  await slider.press(correction > 0 ? 'ArrowRight' : 'ArrowLeft', { delay: 40 })
                }
                const actual = Number(
                  (await slider.getAttribute('aria-valuenow')) ?? (await slider.inputValue()),
                )
                if (Math.abs(actual - action.value) > 1e-7) {
                  throw Error('Slider did not reach requested value')
                }
              } else if (await control.evaluate((el) => el.getAttribute('role') === 'checkbox')) {
                if (((await control.getAttribute('aria-checked')) === 'true') !== action.value) {
                  await control.click()
                }
              } else {
                await control.setChecked(action.value)
              }
            }
            applied.push(action)
          } catch {
            throw new CaptureFailure(
              400,
              'PREVIEW_ACTION_UNAVAILABLE',
              'The requested visible control cannot be operated.',
              'actions.' + index,
              'Read stable target IDs from the draft diagnostics and open enclosing disclosures first.',
            )
          }
          // A UI action can schedule a React render before the worker request is
          // visible. Observe that render, then await its exact current generation.
          await page.evaluate(
            () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          )
          calculationSteps.push({
            actionIndex: index,
            ...(await calculationsSettled(page, { allowInputBlocked: true })),
          })
        }
        if (applied.length) {
          captures.push(await frame(page, input, 'after'))
        }
        if (errors.length) {
          throw new CaptureFailure(503, 'PREVIEW_RENDER_FAILED', 'Renderer reported a page error.')
        }
        const diagnostics = await page.evaluate(() => window.__workpaneExperiencePreview ?? {})
        return {
          captures,
          applied,
          diagnostics: { ...diagnostics, blockedRequests, calculationSteps },
          sourceHash: document.sourceHash,
          runtime: document.artifact?.runtime,
          catalog: document.artifact?.catalog,
          build: await buildHash(dist),
        }
      } catch (error) {
        if (error instanceof CaptureFailure) {
          throw error
        }
        throw new CaptureFailure(
          503,
          timedOut ? 'PREVIEW_RENDER_TIMEOUT' : 'PREVIEW_RENDER_FAILED',
          'Preview did not finish rendering.',
          '$',
          error.message?.slice(0, 400),
        )
      } finally {
        clearTimeout(timer)
        await context?.close().catch(() => {})
        active--
      }
    },
    async close() {
      await (await promise)?.close()
    },
  }
}
async function buildHash(dist) {
  return createHash('sha256')
    .update(await readFile(join(dist, 'index.html')))
    .digest('hex')
}
async function calculationsSettled(page, { allowInputBlocked = false } = {}) {
  await page.waitForFunction(
    () =>
      window.__workpaneExperiencePreview?.calculationStatus &&
      window.__workpaneExperiencePreview.calculationStatus !== 'pending',
  )
  const state = await page.evaluate(() => ({
    status: window.__workpaneExperiencePreview?.calculationStatus,
    error: window.__workpaneExperiencePreview?.calculationError ?? null,
  }))
  if (state.status === 'ready' && !state.error) {
    return state
  }
  // Only an action on an initially valid model may produce this expected input
  // validation state. Keep the blocked/error evidence; it is not a successful
  // calculation. VM/output failures and initially invalid models still fail.
  if (
    allowInputBlocked &&
    state.status === 'blocked' &&
    state.error?.code === 'CALCULATION_INPUT'
  ) {
    return state
  }
  const error = state.error || {}
  throw new CaptureFailure(
    422,
    error.code || 'PREVIEW_CALCULATION_FAILED',
    error.message || 'The model could not calculate this input.',
    'calculations.' + (error.calculationId || ''),
    'Check the pure function, declared output schema and current inputs. No preview was accepted for this failed result.',
  )
}
function measureStackGaps(element) {
  const isVisible = (node) =>
    node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible'
  const targetId = (node) =>
    node.dataset.experienceId || node.querySelector('[data-experience-id]')?.dataset.experienceId
  const spacingWarnings = []
  function isVerticalStack(layout) {
    if (!isVisible(layout)) {
      return false
    }
    if (layout.classList.contains('experience-grid')) {
      return getComputedStyle(layout).gridTemplateColumns.trim().split(/\s+/).length === 1
    }
    return true
  }
  function measureStack(layout) {
    const owner = layout.closest(
      '[data-experience-component="Col"],[data-experience-component="Grid"]',
    )
    const isSection =
      owner?.dataset.experienceSpacing === 'section' ||
      !layout.parentElement.closest(
        '.openui-intelligent-col,.experience-grid,.openui-intelligent-card',
      )
    const limit = isSection ? 24 : 12
    const children = [...layout.children].filter(isVisible)
    for (let index = 1; index < children.length && spacingWarnings.length < 12; index++) {
      const before = children[index - 1]
      const after = children[index]
      const gap = Math.round(
        after.getBoundingClientRect().top - before.getBoundingClientRect().bottom,
      )
      if (gap > limit) {
        spacingWarnings.push({
          layout: targetId(owner || layout),
          before: targetId(before),
          after: targetId(after),
          gap,
          limit,
        })
      }
    }
  }
  for (const layout of element.querySelectorAll('.openui-intelligent-col,.experience-grid')) {
    if (isVerticalStack(layout)) {
      measureStack(layout)
    }
    if (spacingWarnings.length >= 12) {
      break
    }
  }
  return spacingWarnings
}

async function positionPreview(page, input) {
  if (input.sectionId) {
    const target = page
      .locator('[data-experience-id=' + JSON.stringify(input.sectionId) + ']')
      .filter({ visible: true })
      .first()
    if (!(await target.isVisible())) {
      throw new CaptureFailure(
        400,
        'PREVIEW_SECTION_HIDDEN',
        'Section is not visible.',
        'sectionId',
      )
    }
    await target.scrollIntoViewIfNeeded()
  } else {
    await page.locator('.experience-preview').evaluate((el, y) => {
      el.scrollTop = y
    }, input.scrollY)
  }
}

async function frame(page, input, phase) {
  await positionPreview(page, input)
  const preview = page.locator('.experience-preview')
  const spacingWarnings = input.width <= 430 ? await preview.evaluate(measureStackGaps) : []
  const measures = await preview.evaluate((element) => ({
    scrollY: element.scrollTop,
    contentHeight: element.scrollHeight,
    horizontalOverflow: element.scrollWidth > element.clientWidth + 1,
    targets: [
      ...new Set(
        [...element.querySelectorAll('[data-experience-id]')]
          .filter(
            (node) =>
              node.getClientRects().length && getComputedStyle(node).visibility === 'visible',
          )
          .map((node) => node.dataset.experienceId),
      ),
    ].slice(0, 200),
  }))
  let bytes
  for (const quality of [76, 58, 42]) {
    bytes = await page.screenshot({ type: 'jpeg', quality, animations: 'disabled', timeout: 3200 })
    if (bytes.length <= 150000) {
      break
    }
  }
  if (bytes.length > 150000) {
    throw new CaptureFailure(400, 'PREVIEW_IMAGE_TOO_LARGE', 'Choose a smaller viewport.', 'width')
  }
  return {
    phase,
    mimeType: 'image/jpeg',
    data: bytes.toString('base64'),
    width: input.width,
    height: input.height,
    ...measures,
    spacingWarnings,
  }
}
