{
  let palette
  let mode
  try {
    palette = localStorage.getItem('workpane.appearance.palette')
    mode = localStorage.getItem('workpane.appearance.mode')
  } catch {
    // Follow the system color scheme when storage is unavailable.
  }
  const systemMode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  const scheme = mode === 'light' || mode === 'dark' ? mode : systemMode
  const root = document.documentElement
  root.dataset.colorScheme = scheme
  if (palette) {
    root.dataset.workpanePalette = palette
  }
  try {
    if (sessionStorage.getItem('workpane.refresh-pending') === 'true') {
      sessionStorage.removeItem('workpane.refresh-pending')
      root.dataset.workpaneRefreshing = 'true'
    }
  } catch {
    // Appearance still applies when session storage is unavailable.
  }
  const themeColors = document.querySelectorAll('meta[name="theme-color"]')
  const color = [...themeColors].find((meta) => meta.media.includes(scheme))?.content
  if (color) {
    themeColors.forEach((meta) => {
      meta.content = color
    })
  }
}
