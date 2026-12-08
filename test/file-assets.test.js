import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from '@playwright/test'
import { openStore } from '../src/store.js'

test(
  'File assets preserve isolation, integrity, and stable references',
  { timeout: 45_000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'workpane-assets-'))
    const importRoot = join(dir, 'import')
    await mkdir(importRoot)
    const store = openStore(dir)
    const scope = store.createWorkspace({ title: 'Asset Test' }).id
    const other = store.createWorkspace({ title: 'Other' }).id
    store.close()
    const port = createServer()
    port.listen(0, '127.0.0.1')
    await once(port, 'listening')
    const origin = 'http://127.0.0.1:' + port.address().port
    port.close()
    await once(port, 'close')
    const token = randomUUID()
    const env = {
      ...process.env,
      WORKPANE_LOCAL_ORIGIN: origin,
      WORKPANE_TOKEN: token,
      WORKPANE_DATA_DIR: dir,
      WORKPANE_ASSET_IMPORT_ROOTS_JSON: JSON.stringify([
        { id: 'fixture', label: 'Fixture', path: importRoot },
      ]),
    }
    let child
    const start = async () => {
      child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      await Promise.race([
        new Promise((resolve) =>
          child.stdout.on('data', (chunk) => {
            if (chunk.toString().includes('Workpane ready')) {
              resolve()
            }
          }),
        ),
        once(child, 'exit').then(([code]) => {
          throw new Error('Workpane exited ' + code)
        }),
      ])
    }
    const stop = async () => {
      if (child?.exitCode === null) {
        const exit = once(child, 'exit')
        child.kill('SIGTERM')
        const force = setTimeout(() => child.kill('SIGKILL'), 3000)
        try {
          await exit
        } finally {
          clearTimeout(force)
        }
      }
    }
    const jsonPost = (path, payload) =>
      fetch(origin + path, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
    const upload = (payload, content, bearer = true) =>
      fetch(origin + '/api/assets/upload', {
        method: 'POST',
        headers: {
          ...(bearer ? { authorization: 'Bearer ' + token } : {}),
          'content-type': 'application/octet-stream',
          'x-workpane-upload': Buffer.from(JSON.stringify(payload)).toString('base64url'),
        },
        body: content,
      })
    const picture = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aioAAAAASUVORK5CYII=',
      'base64',
    )
    let browser
    try {
      await start()
      const hash = createHash('sha256').update(picture).digest('hex')
      const payload = {
        workspaceId: scope,
        filename: 'Test.png',
        requestId: randomUUID(),
        sizeBytes: picture.length,
        sha256: hash,
      }
      assert.equal((await upload(payload, picture, false)).status, 403)
      assert.equal((await upload({ ...payload, sha256: '0'.repeat(64) }, picture)).status, 409)
      assert.equal((await upload({ ...payload, filename: '../test.png' }, picture)).status, 400)
      assert.equal((await upload({ ...payload, filename: 'x.svg' }, picture)).status, 415)
      assert.equal((await upload({ ...payload, sizeBytes: 51 * 1024 * 1024 }, picture)).status, 413)
      for (const invalid of [Buffer.from('%PDF-1.4\n1 0 obj\n'), Buffer.from('SlZCRVJpMHhMakU9')]) {
        const rejected = await upload(
          {
            ...payload,
            filename: 'truncated.pdf',
            sizeBytes: invalid.length,
            sha256: createHash('sha256').update(invalid).digest('hex'),
          },
          invalid,
        )
        assert.equal(rejected.status, 415)
        assert.match((await rejected.json()).error, /incomplete PDF/)
      }
      const foreign = await (
        await jsonPost('/api/organization/folder', {
          workspaceId: other,
          action: 'create',
          name: 'Foreign folder',
        })
      ).json()
      assert.equal((await upload({ ...payload, folderId: foreign.id }, picture)).status, 404)
      assert.deepEqual(await readdir(join(dir, 'file-assets', 'staging')), [])
      assert.deepEqual(await readdir(join(dir, 'file-assets', 'blobs')), [])
      assert.deepEqual(
        (await (await jsonPost('/api/assets/list', { workspaceId: scope })).json()).assets,
        [],
      )
      const uploaded = await upload(payload, picture)
      assert.equal(uploaded.status, 201, await uploaded.clone().text())
      const asset = await uploaded.json()
      assert.equal(asset.sha256, hash)
      assert.equal((await (await upload(payload, picture)).json()).assetId, asset.assetId)
      const path = '/api/assets/' + scope + '/' + asset.assetId + '/' + asset.revisionId
      const range = await fetch(origin + path, { headers: { range: 'bytes=0-7' } })
      assert.equal(range.status, 206)
      assert.deepEqual(Buffer.from(await range.arrayBuffer()), picture.subarray(0, 8))
      assert.equal((await fetch(origin + path.replace(scope, other))).status, 404)
      assert.equal((await fetch(origin + path, { headers: { range: 'bytes=500-' } })).status, 416)
      await writeFile(join(importRoot, 'original.png'), picture)
      await symlink(join(importRoot, 'original.png'), join(importRoot, 'alias.png'))
      const spec = { workspaceId: scope, root: 'fixture', path: 'original.png' }
      assert.equal(
        (await jsonPost('/api/assets/import-local', { ...spec, path: 'alias.png' })).status,
        404,
      )
      assert.equal(
        (await jsonPost('/api/assets/import-local', { ...spec, path: '../original.png' })).status,
        404,
      )
      const local = await jsonPost('/api/assets/import-local', spec)
      assert.equal(local.status, 201, await local.clone().text())
      assert.deepEqual(await readdir(join(dir, 'file-assets', 'blobs')), [hash])

      browser = await chromium.launch()
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      const embedIds = [asset.assetId]
      for (let index = 2; index <= 25; index++) {
        const response = await upload(
          { ...payload, filename: `Embed-${index}.png`, requestId: randomUUID() },
          picture,
        )
        assert.equal(response.status, 201, await response.clone().text())
        embedIds.push((await response.json()).assetId)
      }
      const markdown = [embedIds[0], ...embedIds]
        .map((id) => `![Fixture](workpane-asset:${id})`)
        .join('\n\n')
      const md = await jsonPost('/api/content', {
        workspaceId: scope,
        title: 'Markdown fixture',
        kind: 'markdown',
        entry: 'doc.md',
        files: [{ path: 'doc.md', data: markdown }],
      })
      const item = await md.json()
      await page.goto(origin + item.link)
      const lastEmbed = page.getByRole('img', { name: 'Embed-24.png' })
      await lastEmbed.scrollIntoViewIfNeeded()
      await page.waitForFunction(() =>
        Array.from(document.images).some(
          (image) => image.alt === 'Embed-24.png' && image.naturalWidth > 0,
        ),
      )
      assert.equal(await page.locator('.document [data-wp-asset] img').count(), 24)
      assert.equal(await page.getByRole('img', { name: 'Embed-25.png' }).count(), 0)
      const pdf = await readFile(
        new URL('../web/gallery/media/repair-estimate.pdf', import.meta.url),
      )
      const pdfUpload = await upload(
        {
          ...payload,
          filename: 'Repeated.pdf',
          requestId: randomUUID(),
          sizeBytes: pdf.length,
          sha256: createHash('sha256').update(pdf).digest('hex'),
        },
        pdf,
      )
      assert.equal(pdfUpload.status, 201, await pdfUpload.clone().text())
      const pdfId = (await pdfUpload.json()).assetId
      const repeatedMarkdown = [...Array(32).fill(pdfId), ...embedIds.slice(0, 23)]
        .map((id) => `![Fixture](workpane-asset:${id})`)
        .join('\n\n')
      const repeated = await jsonPost('/api/content', {
        workspaceId: scope,
        title: 'Repeated PDF fixture',
        kind: 'markdown',
        entry: 'doc.md',
        files: [{ path: 'doc.md', data: repeatedMarkdown }],
      })
      assert.equal(repeated.status, 201, await repeated.clone().text())
      await page.goto(origin + (await repeated.json()).link)
      await page.getByRole('img', { name: 'Embed-23.png' }).waitFor()
      assert.equal(await page.locator('.document .embedded-pdf').count(), 1)
      assert.equal(await page.getByRole('link', { name: /Repeated\.pdf/ }).count(), 32)
      await page.goto(origin + item.link)
      const folder = await (
        await jsonPost('/api/organization/folder', {
          workspaceId: scope,
          action: 'create',
          name: 'Materials',
        })
      ).json()
      const moved = await (
        await jsonPost('/api/organization/content', {
          workspaceId: scope,
          contentId: asset.assetId,
          folderId: folder.id,
          title: 'Renamed fixture',
        })
      ).json()
      assert.equal(moved.revisionId, asset.revisionId)
      assert.equal((await fetch(origin + path)).status, 200)
      const mutate = (action) =>
        jsonPost('/api/organization/lifecycle', {
          workspaceId: scope,
          contentId: asset.assetId,
          action,
        })
      await mutate('archive')
      assert.equal((await fetch(origin + path)).status, 200)
      await mutate('trash')
      assert.equal((await fetch(origin + path)).status, 410)
      await page.reload()
      await page.getByText('文件不可用').first().waitFor()
      await mutate('restore')
      await browser.close()
      browser = null
      await stop()
      await start()
      assert.deepEqual(Buffer.from(await (await fetch(origin + path)).arrayBuffer()), picture)
    } finally {
      await browser?.close()
      await stop()
      await rm(dir, { recursive: true, force: true })
    }
  },
)
