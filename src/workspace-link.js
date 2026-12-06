const WORKSPACE_PATH = /^\/w\/([0-9a-f-]{36})\/?$/
const CONTENT_ID = /^[0-9a-f-]{36}$/

export function readWorkspaceLink(url, origin) {
  if (url.origin !== origin || url.hash) {
    return null
  }
  const match = WORKSPACE_PATH.exec(url.pathname)
  if (!match) {
    return null
  }
  const contentId = url.searchParams.get('content')
  const revisionId = url.searchParams.get('revision')
  if (contentId !== null && !CONTENT_ID.test(contentId)) {
    return null
  }
  if (revisionId !== null && (!contentId || !CONTENT_ID.test(revisionId))) {
    return null
  }
  return { workspaceId: match[1], contentId, revisionId }
}
