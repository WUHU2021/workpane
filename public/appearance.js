try {
  const palette = localStorage.getItem('workpane.appearance.palette')
  if (palette) {
    document.documentElement.dataset.workpanePalette = palette
  }
} catch {
  /* Appearance remains at the default when browser storage is unavailable. */
}
