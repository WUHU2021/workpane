// Run after prepare:openui. Uses a fresh Vite cache so patched dependencies are observed.
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Renderer } from '@openuidev/react-lang'
import { library } from '@openuidev/intelligent-ui-library'
const root = new URL('../../', import.meta.url).pathname
const cache = await mkdtemp(join(tmpdir(), 'wp-svg-vite-'))
await symlink(join(root, 'node_modules'), join(cache, 'node_modules'), 'dir')
const namedProgram =
  'circle = Circle(10,10,3)\ngroup = G([circle],"translate(5 5)")\nroot = Col([Svg([group],"0 0 100 100","Named primitives")])'
await writeFile(
  join(cache, 'named.jsx'),
  `import React from 'react';import {createRoot} from 'react-dom/client';import {ExperienceRenderer} from '${root}web/experience.jsx';const el=document.createElement('div');el.id='named-probe';document.body.append(el);createRoot(el).render(<ExperienceRenderer artifact={{program:${JSON.stringify(namedProgram)},stateSchema:{version:1,fields:[]},calculations:[],actions:[]}} state={{}}/>);`,
)
const server = await createServer({
  root,
  cacheDir: cache,
  server: { host: '127.0.0.1', port: 0, fs: { allow: [root, cache] } },
  logLevel: 'warn',
})
await server.listen()
let browser
try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/test/e2e/experience-reference.html?case=launch`,
  )
  await page.waitForFunction(
    () => window.__workpaneExperiencePreview?.calculationStatus === 'ready',
  )
  const gantt = await page.locator('[data-experience-id="gantt"]').evaluate((el) => {
    const svg = el.querySelector('svg')
    const box = svg.getBBox()
    return {
      canvases: el.querySelectorAll('svg').length,
      rects: svg.querySelectorAll('rect').length,
      texts: svg.querySelectorAll('text').length,
      label: svg.getAttribute('aria-label'),
      viewBox: svg.getAttribute('viewBox'),
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      wrongNamespace: [...svg.querySelectorAll('*')].some(
        (n) => n.namespaceURI !== 'http://www.w3.org/2000/svg',
      ),
    }
  })
  assert.equal(gantt.canvases, 1)
  assert.equal(gantt.rects, 7)
  assert.equal(gantt.texts, 15)
  assert.equal(gantt.wrongNamespace, false)
  assert.ok(gantt.label)
  assert.ok(gantt.box.width <= 300 && gantt.box.height <= 265)
  assert.deepEqual(errors, [])
  await page.evaluate((url) => import(url), '/@fs' + join(cache, 'named.jsx'))
  await page.locator('#named-probe svg circle').waitFor()
  const named = await page.locator('#named-probe svg').evaluate((svg) => ({
    canvases: document.querySelectorAll('#named-probe svg').length,
    circles: svg.querySelectorAll('g > circle').length,
    htmlChildren: [...svg.querySelectorAll('*')].filter(
      (n) => n.namespaceURI !== 'http://www.w3.org/2000/svg',
    ).length,
    box: {
      x: svg.getBBox().x,
      y: svg.getBBox().y,
      width: svg.getBBox().width,
      height: svg.getBBox().height,
    },
  }))
  assert.deepEqual(named, {
    canvases: 1,
    circles: 1,
    htmlChildren: 0,
    box: { x: 12, y: 12, width: 6, height: 6 },
  })
  const program =
    'root = Col([Svg([Rect(0,0,10,10),@Each([20,40],"x",@Each([30,50],"y",Circle(x,y,2))),G([@Each([60,80],"x",Rect(x,10,5,5))],"translate(1 2)")],"0 0 100 100","One coordinate space")])'
  await page.setContent(
    renderToStaticMarkup(
      React.createElement(Renderer, {
        response: program,
        library,
        isStreaming: false,
        publishObservability: false,
      }),
    ),
  )
  const nested = await page.locator('svg').evaluate((svg) => {
    const box = svg.getBBox()
    return {
      canvases: document.querySelectorAll('svg').length,
      rects: svg.querySelectorAll('rect').length,
      circles: svg.querySelectorAll('circle').length,
      groupRects: svg.querySelectorAll('g > rect').length,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
    }
  })
  assert.deepEqual(nested, {
    canvases: 1,
    rects: 3,
    circles: 4,
    groupRects: 2,
    box: { x: 0, y: 0, width: 86, height: 52 },
  })
  console.log(JSON.stringify({ gantt, nested, named }))
} finally {
  await browser?.close()
  await server.close()
  await rm(cache, { recursive: true, force: true })
}
