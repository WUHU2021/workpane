export async function resetGallery(page) {
  await Promise.all([
    page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame()),
    page.getByRole('button', { name: 'Reset', exact: true }).click(),
  ])
}
