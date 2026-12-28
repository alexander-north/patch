// Run before the first paint, even while the editor bundle is loading.
;(() => {
  let theme
  try {
    theme = localStorage.getItem('patch-theme')
  } catch {
    // Storage may be disabled.
  }
  if (theme !== 'light' && theme !== 'dark')
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
})()
