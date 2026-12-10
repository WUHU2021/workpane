import { t } from './i18n.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Image,
  MoreHorizontal,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { DictationField } from './dictation.jsx'
import { ShellMenu, ShellMenuItem } from './shell-menu.jsx'

const types = { html: FileCode2, markdown: BookOpen, text: FileText, image: Image, video: Film }
const sorts = {
  updatedAt: t('explorer.update-date'),
  createdAt: t('explorer.create-date'),
  name: t('explorer.name'),
}
const labels = {
  folders: t('explorer.folder'),
  recent: t('explorer.recently-opened'),
  archived: t('explorer.archive'),
  trashed: t('explorer.trash'),
}
const defaultPreferences = {
  sortBy: 'updatedAt',
  sortDirection: 'desc',
  view: 'folders',
  expanded: [],
}
const folded = (value) => value.normalize('NFC').toLowerCase()
const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1)
const itemTitle = (item) => item.name ?? item.title
const actions = {
  create: t('explorer.new-folder'),
  rename: t('explorer.rename'),
  move: t('explorer.move-to-folder'),
  delete: t('explorer.remove-empty-folder'),
  archive: t('explorer.archive'),
  trash: t('explorer.move-to-trash'),
  restore: t('explorer.restore'),
}

function folderIndex(folders) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  return new Map(
    folders.map((folder) => {
      const names = []
      const parents = []
      for (let parent = folder; parent; parent = byId.get(parent.parentId)) {
        names.unshift(parent.name)
        parents.push(parent.id)
      }
      return [folder.id, { names, parents }]
    }),
  )
}

function ManageDialog({ action, item, home, folders, save, close }) {
  const dialog = useRef(null)
  const [name, setName] = useState(action === 'rename' ? itemTitle(item) : '')
  const [target, setTarget] = useState(
    action === 'create' ? (item?.id ?? '') : (item?.parentId ?? item?.folderId ?? ''),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = action === 'create'
  const rename = action === 'rename'
  const move = action === 'move'
  const clearHome = home && (action === 'archive' || action === 'trash')

  useEffect(() => {
    dialog.current.showModal()
  }, [])
  async function submit(event) {
    event.preventDefault()
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await save({
        action,
        item,
        name: name.trim(),
        destination: target || null,
        clearHome: Boolean(clearHome),
      })
      dialog.current.close()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="organization-dialog"
      aria-labelledby="organization-dialog-title"
      onCancel={(event) => {
        if (busy) {
          event.preventDefault()
        }
      }}
      onClose={close}
    >
      <form onSubmit={submit}>
        <h2 id="organization-dialog-title">{actions[action]}</h2>
        {(create || rename) && (
          <DictationField
            label={t('explorer.name')}
            value={name}
            onValueChange={setName}
            autoFocus
            required
            maxLength={180}
          />
        )}
        {move && (
          <label>
            {t('explorer.destination-folder')}
            <select value={target} onChange={(event) => setTarget(event.target.value)} autoFocus>
              <option value="">{t('explorer.workspace-roots-directory')}</option>
              {folders
                .filter(([, folder]) => !item.name || !folder.parents.includes(item.id))
                .map(([id, folder]) => (
                  <option value={id} key={id}>
                    {folder.names.join(' / ')}
                  </option>
                ))}
            </select>
          </label>
        )}
        {clearHome && <p>{t('explorer.this-is-the-current-home-page-when')}</p>}
        {action === 'trash' && <p>{t('explorer.this-can-then-be-restored-from-the')}</p>}
        {action === 'delete' && <p>{t('explorer.allows-only-the-deletion-of-empty-folders')}</p>}
        {error && (
          <p role="alert" className="organization-error">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => dialog.current.close()}
          >
            {t('explorer.cancel')}
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={busy || ((create || rename) && !name.trim())}
          >
            {create
              ? t('explorer.create')
              : rename || move
                ? t('explorer.save')
                : t('explorer.confirm')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function revealTarget(page, pinned, index) {
  const view = page.status === 'active' ? 'folders' : page.status
  const parents = view === 'folders' && !pinned ? (index.get(page.folderId)?.parents ?? []) : []
  return { view, parents, key: JSON.stringify([page.id, view, parents]) }
}

function scrollCurrentRow(list, row) {
  // Scroll the directory without moving the page or keyboard focus.
  const rowBounds = row.getBoundingClientRect()
  const listBounds = list.getBoundingClientRect()
  if (rowBounds.top < listBounds.top) {
    list.scrollTop += rowBounds.top - listBounds.top
  } else if (rowBounds.bottom > listBounds.bottom) {
    list.scrollTop += rowBounds.bottom - listBounds.bottom
  }
}

function usePageReveal({
  visible,
  page,
  view,
  search,
  pinned,
  index,
  expanded,
  setSearch,
  setPreferences,
}) {
  const list = useRef(null)
  const revealed = useRef(null)
  useLayoutEffect(() => {
    if (!visible || !page) {
      revealed.current = null
      return
    }
    const { view: targetView, parents, key: target } = revealTarget(page, pinned, index)
    if (revealed.current === target) {
      return
    }
    if (view !== targetView || search || parents.some((id) => !expanded.has(id))) {
      setSearch('')
      setPreferences((prefs) => ({
        ...prefs,
        view: targetView,
        expanded: [...new Set([...prefs.expanded, ...parents])],
      }))
      return
    }
    const row = list.current?.querySelector('.explorer-row-button[aria-current="page"]')
    if (!row) {
      return
    }
    revealed.current = target
    scrollCurrentRow(list.current, row)
  })
  return list
}

export function Explorer({
  workspace,
  content,
  activeId,
  visible,
  recent,
  open,
  forget,
  mutate,
  announce,
  readLocal,
  writeLocal,
  upload,
}) {
  const key = 'workpane.explorer.' + workspace.id
  const [preferences, setPreferences] = useState(() => {
    const saved = readLocal(key)
    return {
      sortBy: Object.hasOwn(sorts, saved?.sortBy) ? saved.sortBy : defaultPreferences.sortBy,
      sortDirection: saved?.sortDirection === 'asc' ? 'asc' : defaultPreferences.sortDirection,
      view: Object.hasOwn(labels, saved?.view) ? saved.view : defaultPreferences.view,
      expanded: Array.isArray(saved?.expanded) ? saved.expanded : defaultPreferences.expanded,
    }
  })
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(null)
  const { view, sortBy, sortDirection, expanded } = preferences
  useEffect(() => {
    writeLocal(key, preferences)
  }, [preferences, key, writeLocal])

  const index = useMemo(() => folderIndex(workspace.folders), [workspace.folders])
  const byId = new Map(content.map((item) => [item.id, item]))
  const home = byId.get(workspace.homeContentId)
  const needle = folded(search.trim())
  const sortValue = (item) => (sortBy === 'name' ? folded(itemTitle(item)) : item[sortBy])
  const bySort = (a, b) =>
    (sortDirection === 'asc' ? 1 : -1) * compare(sortValue(a), sortValue(b)) ||
    compare(folded(itemTitle(a)), folded(itemTitle(b))) ||
    compare(a.id, b.id)
  const matching = content.filter(
    (item) =>
      item.status === (view === 'folders' || view === 'recent' ? 'active' : view) &&
      (!needle || folded(item.title).includes(needle)),
  )
  const directory = !needle && view === 'folders'
  const expandedIds = new Set(expanded)
  const list = usePageReveal({
    visible,
    page: byId.get(activeId),
    view,
    search,
    pinned: activeId === home?.id,
    index,
    expanded: expandedIds,
    setSearch,
    setPreferences,
  })
  const groups = new Map()
  let rows
  if (directory) {
    const folders = [...workspace.folders].sort(bySort)
    const files = matching.filter((item) => item.id !== home?.id).sort(bySort)
    for (const item of [...folders, ...files]) {
      const parent = item.name ? item.parentId : item.folderId
      if (!groups.has(parent)) {
        groups.set(parent, [])
      }
      groups.get(parent).push(item)
    }
    rows = home ? [{ item: home, depth: 0, pinned: true }] : []
    const stack = (groups.get(null) ?? []).map((item) => ({ item, depth: 0 })).reverse()
    while (stack.length) {
      const row = stack.pop()
      rows.push(row)
      if (expandedIds.has(row.item.id)) {
        const children = groups.get(row.item.id) ?? []
        for (let i = children.length - 1; i >= 0; i--) {
          stack.push({ item: children[i], depth: row.depth + 1 })
        }
      }
    }
  } else if (view === 'recent') {
    const matches = new Set(matching.map((item) => item.id))
    rows = recent
      .filter((visit) => matches.has(visit.id))
      .map((visit) => ({ item: byId.get(visit.id), depth: 0 }))
  } else {
    rows = matching.sort(bySort).map((item) => ({ item, depth: 0 }))
  }

  function setView(view) {
    setPreferences((prefs) => ({ ...prefs, view }))
    setSearch('')
  }
  function expand(id, force = false) {
    setPreferences((prefs) => ({
      ...prefs,
      expanded: prefs.expanded.includes(id)
        ? force
          ? prefs.expanded
          : prefs.expanded.filter((value) => value !== id)
        : [...prefs.expanded, id],
    }))
  }
  const prompt = (action, item) => setDialog({ action, item })
  async function save({ action, item, name, destination, clearHome }) {
    if (action === 'create') {
      await mutate('folder', { action, name, parentId: destination })
      if (destination) {
        expand(destination, true)
      }
      setView('folders')
      return
    }
    if (item.name) {
      const input = { folderId: item.id, action }
      if (action === 'rename') {
        input.name = name
      }
      if (action === 'move') {
        input.parentId = destination
      }
      await mutate('folder', input)
      if (action === 'move' && destination) {
        expand(destination, true)
      }
      return
    }
    if (action === 'rename' || action === 'move') {
      await mutate('content', {
        contentId: item.id,
        ...(action === 'rename' ? { title: name } : { folderId: destination }),
      })
      if (action === 'move' && destination) {
        expand(destination, true)
      }
      return
    }
    const result = await mutate('lifecycle', { contentId: item.id, action, clearHome })
    if (result.restoredToRoot) {
      announce(t('explorer.recovered'), t('explorer.the-original-folder-does-not-exist-and'))
    }
  }
  function settings(homeContentId) {
    mutate('workspace', { homeContentId }).catch((error) =>
      announce(t('explorer.home-page-setting-failed'), error.message),
    )
  }
  function itemMenu(item, pinned = false) {
    const label = itemTitle(item)
    return (
      <ShellMenu
        icon={MoreHorizontal}
        label={pinned ? t('explorer.homepage-operations') : label + t('explorer.operations')}
      >
        {({ run }) => (
          <>
            {item.name ? (
              <>
                <ShellMenuItem icon={Upload} onClick={() => run(() => upload(item.id))}>
                  {t('explorer.upload-to-this-folder')}
                </ShellMenuItem>
                <ShellMenuItem icon={FolderPlus} onClick={() => run(() => prompt('create', item))}>
                  {t('explorer.new-subfolder')}
                </ShellMenuItem>
                {['rename', 'move', 'delete'].map((action) => (
                  <ShellMenuItem key={action} onClick={() => run(() => prompt(action, item))}>
                    {actions[action]}
                  </ShellMenuItem>
                ))}
              </>
            ) : item.status === 'active' ? (
              <>
                {view === 'recent' && !pinned && (
                  <ShellMenuItem icon={Clock} onClick={() => run(() => forget(item.id))}>
                    {t('explorer.remove-from-recent-record')}
                  </ShellMenuItem>
                )}
                {['rename', 'move'].map((action) => (
                  <ShellMenuItem key={action} onClick={() => run(() => prompt(action, item))}>
                    {actions[action]}
                  </ShellMenuItem>
                ))}
                <ShellMenuItem
                  icon={Home}
                  onClick={() => run(() => settings(item.id === home?.id ? null : item.id))}
                >
                  {item.id === home?.id
                    ? t('explorer.unset-home-page')
                    : t('explorer.set-home-page')}
                </ShellMenuItem>
                <ShellMenuItem icon={Archive} onClick={() => run(() => prompt('archive', item))}>
                  {t('explorer.archive')}
                </ShellMenuItem>
                <ShellMenuItem icon={Trash2} onClick={() => run(() => prompt('trash', item))}>
                  {t('explorer.move-to-trash')}
                </ShellMenuItem>
              </>
            ) : (
              <>
                <ShellMenuItem onClick={() => run(() => prompt('restore', item))}>
                  {item.status === 'archived'
                    ? t('explorer.cancel-archive')
                    : t('explorer.restore')}
                </ShellMenuItem>
                {item.status === 'archived' && (
                  <ShellMenuItem icon={Trash2} onClick={() => run(() => prompt('trash', item))}>
                    {t('explorer.move-to-trash')}
                  </ShellMenuItem>
                )}
              </>
            )}
          </>
        )}
      </ShellMenu>
    )
  }

  return (
    <>
      <div className="explorer-tabs">
        <button
          className="button"
          type="button"
          aria-pressed={view === 'folders'}
          onClick={() => setView('folders')}
        >
          {t('explorer.folder')}
        </button>
        <button
          className="button"
          type="button"
          aria-pressed={view === 'recent'}
          onClick={() => setView('recent')}
        >
          {t('explorer.recently-opened')}
        </button>
        <ShellMenu label={t('explorer.content-browse-menu')} icon={MoreHorizontal}>
          {({ section, setSection, run }) =>
            section === 'sort' ? (
              <>
                {Object.entries(sorts).map(([value, label]) => (
                  <ShellMenuItem
                    key={value}
                    checked={sortBy === value}
                    onClick={() => setPreferences((prefs) => ({ ...prefs, sortBy: value }))}
                  >
                    {label}
                  </ShellMenuItem>
                ))}
                <div className="shell-menu-section" role="presentation" />
                {[
                  ['asc', t('explorer.ascending')],
                  ['desc', t('explorer.descending')],
                ].map(([value, label]) => (
                  <ShellMenuItem
                    key={value}
                    checked={sortDirection === value}
                    onClick={() => setPreferences((prefs) => ({ ...prefs, sortDirection: value }))}
                  >
                    {label}
                  </ShellMenuItem>
                ))}
              </>
            ) : (
              <>
                <ShellMenuItem icon={FolderPlus} onClick={() => run(() => prompt('create'))}>
                  {t('explorer.new-folder')}
                </ShellMenuItem>
                <ShellMenuItem onClick={() => setSection('sort')}>
                  {t('explorer.sort')} {sorts[sortBy]} ·{' '}
                  {sortDirection === 'asc' ? t('explorer.ascending') : t('explorer.descending')}
                </ShellMenuItem>
                <ShellMenuItem
                  icon={Archive}
                  checked={view === 'archived'}
                  onClick={() => run(() => setView('archived'))}
                >
                  {t('explorer.archive')}
                </ShellMenuItem>
                <ShellMenuItem
                  icon={Trash2}
                  checked={view === 'trashed'}
                  onClick={() => run(() => setView('trashed'))}
                >
                  {t('explorer.trash')}
                </ShellMenuItem>
              </>
            )
          }
        </ShellMenu>
      </div>
      <div className="search explorer-search">
        <Search size={15} aria-hidden="true" />
        <DictationField
          aria-label={t('explorer.search-content-title')}
          placeholder={
            view === 'folders'
              ? t('explorer.search-content-title')
              : t('explorer.search') + labels[view]
          }
          value={search}
          onValueChange={setSearch}
        />
      </div>
      {(view === 'archived' || view === 'trashed') && (
        <h3 className="explorer-view-title">{labels[view]}</h3>
      )}
      <ul
        ref={list}
        className={directory ? 'explorer-list explorer-directory' : 'explorer-list'}
        aria-label={needle ? t('explorer.title-search-results') : labels[view]}
      >
        {rows.map(({ item, depth, pinned }) => {
          const isFolder = Boolean(item.name)
          const opened = expandedIds.has(item.id)
          const Chevron = opened ? ChevronDown : ChevronRight
          const FolderIcon = opened ? FolderOpen : Folder
          const ContentIcon = pinned ? Home : (types[item.kind] ?? FileText)
          const Icon = isFolder ? FolderIcon : ContentIcon
          const path = index.get(item.folderId)?.names.join(' / ') || t('explorer.root-directory')
          const label = itemTitle(item)
          return (
            <li
              key={item.id}
              className={pinned ? 'explorer-row explorer-home' : 'explorer-row'}
              style={{ '--tree-depth': Math.min(depth, 6) }}
              data-upload-folder={isFolder ? item.id : undefined}
            >
              <button
                type="button"
                className="explorer-row-button"
                title={directory ? label : label + ' · ' + path}
                aria-label={pinned ? t('explorer.workspace-home-page') : label}
                aria-description={directory ? undefined : path}
                aria-current={!isFolder && activeId === item.id ? 'page' : undefined}
                aria-expanded={isFolder ? opened : undefined}
                onClick={() => (isFolder ? expand(item.id) : open(item, pinned))}
              >
                {isFolder && <Chevron size={13} className="explorer-chevron" aria-hidden="true" />}
                <Icon size={16} className="explorer-item-icon" aria-hidden="true" />
                <span className="explorer-label">
                  <strong>{label}</strong>
                  {!directory && view !== 'recent' && <small>{path}</small>}
                </span>
              </button>
              {itemMenu(item, pinned)}
            </li>
          )
        })}
      </ul>
      {!rows.length && (
        <p className="empty-list">
          {needle
            ? t('explorer.no-matches')
            : {
                folders: t('explorer.it-s-not-here-yet'),
                recent: t('explorer.no-recently-opened-contents'),
                archived: t('explorer.no-archive'),
                trashed: t('explorer.waste-paper-is-empty'),
              }[view]}
        </p>
      )}
      {dialog && (
        <ManageDialog
          {...dialog}
          home={dialog.item?.id === home?.id}
          folders={[...index].sort((a, b) =>
            a[1].names.join(' / ').localeCompare(b[1].names.join(' / ')),
          )}
          save={save}
          close={() => setDialog(null)}
        />
      )}
    </>
  )
}
