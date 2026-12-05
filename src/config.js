import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { isIP } from 'node:net'
import { z } from 'zod'

import { validatedLocalUrl } from './local-origin.js'
export { localUrl } from './local-origin.js'
export const dataDirectory = (env) =>
  env.WORKPANE_DATA_DIR || join(env.XDG_STATE_HOME || join(homedir(), '.local/state'), 'workpane')

function readCommand(value) {
  if (!value) {
    return null
  }
  try {
    const command = JSON.parse(value)
    if (
      Array.isArray(command) &&
      command.length &&
      command.every((part) => typeof part === 'string' && !part.includes('\0')) &&
      command[0]
    ) {
      return command
    }
  } catch {
    /* Report the config key without including its contents. */
  }
  throw new Error(
    'WORKPANE_DICTATION_COMMAND_JSON must be a JSON array containing an executable and optional arguments',
  )
}

function readFileRoots(value) {
  if (!value) {
    return []
  }
  try {
    const mounts = JSON.parse(value)
    if (
      Array.isArray(mounts) &&
      mounts.length <= 16 &&
      mounts.every(
        (mount) =>
          mount &&
          /^[a-z0-9][a-z0-9-]{0,39}$/.test(mount.id) &&
          typeof mount.label === 'string' &&
          mount.label.trim().length &&
          mount.label.length <= 80 &&
          typeof mount.path === 'string' &&
          isAbsolute(mount.path),
      ) &&
      new Set(mounts.map((mount) => mount.id)).size === mounts.length
    ) {
      return mounts
    }
  } catch {
    /* Report the key without including private paths. */
  }
  throw new Error('WORKPANE_FILE_ROOTS_JSON must list unique id, label and absolute path entries')
}

export function serverConfig(env = process.env) {
  const localOrigin = validatedLocalUrl(env)
  const assetQuotaMiB = Number(env.WORKPANE_ASSET_QUOTA_MIB || 2048)
  const token = env.WORKPANE_TOKEN ?? ''
  const webOrigin = env.WORKPANE_WEB_ORIGIN ? new URL(env.WORKPANE_WEB_ORIGIN) : null
  const webHost = env.WORKPANE_WEB_HOST || '127.0.0.1'
  const webPort = Number(env.WORKPANE_WEB_PORT || 18931)
  const webUser = env.WORKPANE_WEB_USER || 'workpane'
  const webPassword = env.WORKPANE_WEB_PASSWORD || ''
  const webHiddenWorkspaces = new Set(
    z.array(z.uuid()).parse(
      (env.WORKPANE_WEB_HIDDEN_WORKSPACES || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  )
  if (token.length < 32) {
    throw new Error('Set WORKPANE_TOKEN to a random secret of at least 32 characters')
  }
  if (!Number.isSafeInteger(assetQuotaMiB) || assetQuotaMiB < 50 || assetQuotaMiB > 1048576) {
    throw new Error('WORKPANE_ASSET_QUOTA_MIB must be an integer between 50 and 1048576')
  }
  if (
    webOrigin &&
    (!['http:', 'https:'].includes(webOrigin.protocol) ||
      webOrigin.href !== webOrigin.origin + '/' ||
      !isIP(webHost) ||
      !Number.isInteger(webPort) ||
      webPort < 1 ||
      webPort > 65535 ||
      webPort === Number(localOrigin.port) ||
      !/^[A-Za-z0-9_.-]{1,64}$/.test(webUser) ||
      webPassword.length < 24 ||
      webPassword.length > 256)
  ) {
    throw new Error(
      'The network listener needs a canonical HTTP(S) origin, an IP bind address, a separate port and a password of 24–256 characters',
    )
  }
  if (!webOrigin && (env.WORKPANE_WEB_HOST || env.WORKPANE_WEB_PORT || webPassword)) {
    throw new Error('Set WORKPANE_WEB_ORIGIN to enable the authenticated network listener')
  }
  return {
    localOrigin,
    webOrigin,
    webHost,
    webPort,
    webUser,
    webPassword,
    token,
    webHiddenWorkspaces,
    fileRoots: readFileRoots(env.WORKPANE_FILE_ROOTS_JSON),
    fileBrowserOnWeb: env.WORKPANE_FILE_WEB_ENABLED === 'true',
    assetImportRoots: readFileRoots(env.WORKPANE_ASSET_IMPORT_ROOTS_JSON || '[]'),
    assetQuotaBytes: assetQuotaMiB * 1024 * 1024,
    stateDir: dataDirectory(env),
    dictationCommand: readCommand(env.WORKPANE_DICTATION_COMMAND_JSON),
    reviewAgentScopes: new Set(
      (env.WORKPANE_REVIEW_AGENT_WORKSPACES || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
    tasksDisabled: env.WORKPANE_TASKS_DISABLED === 'true',
    pushDisabled: env.WORKPANE_PUSH_DISABLED === 'true',
    pushSubject: env.WORKPANE_PUSH_SUBJECT,
  }
}
