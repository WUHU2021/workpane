export const localUrl = (env) => new URL(env.WORKPANE_LOCAL_ORIGIN || 'http://127.0.0.1:18930')

export function validatedLocalUrl(env) {
  const url = localUrl(env)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.href !== url.origin + '/'
  ) {
    throw new Error('WORKPANE_LOCAL_ORIGIN must be http://127.0.0.1:<port>')
  }
  return url
}
