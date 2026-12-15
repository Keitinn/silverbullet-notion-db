// The editor can re-render the navigation as the new frontmatter reaches the
// index. Re-open a detached menu, but never dispatch an action a second time.
module.exports = async function selectAction(tabs, name) {
  const trigger = tabs.getByRole('button', { name: 'View actions', exact: true })
  const item = tabs.getByRole('menuitem', { name, exact: true })
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!(await item.isVisible())) await trigger.click()
    try {
      await item.click({ timeout: 1500 })
      return
    } catch (error) {
      if (!error.message.includes('detached from the DOM') || attempt === 3) throw error
    }
  }
}
