/**
 * Collect the extra plugin panel launchers in the left sidebar into the More menu.
 *
 * The sidebar hides a panel launcher exactly when the host's in-memory pin store
 * marks it "unpinned"; the built-in More menu (entry-customization rows) then
 * lists it. The host exposes no load-time setter for that store, so this plugin
 * applies the same state the user would get from each row's own "unpin from
 * sidebar" button, right after the sidebar renders: it finds the panel-list nav,
 * and for every row whose pin button carries the panel's name, invokes it. The
 * result is a clean sidebar on every page load (pins are session-scoped, like the
 * host's own manual pinning), with the folded panels reachable from More and
 * their pin-back action still working.
 *
 * The `sidebar.panellist.actions` registration below is a fallback: if the DOM
 * pass could not run yet (e.g. the sidebar was collapsed), the first time the
 * More menu mounts it unpins the remaining panels through the owner-provided
 * `onPinnedChange`, using the same native menu rows.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-sidebar-plugin-fold',
  factory(require) {
    const React = require('react')

    /**
     * Located by structure, not by hashed class names: the panel-list nav is the
     * `<nav>` that owns the More launcher (`button[aria-haspopup="menu"]`), and
     * each panel launcher is one of its direct `<div>` children.
     * @returns the panel-list nav, when mounted.
     */
    function findPanelNav() {
      for (const nav of document.querySelectorAll('nav')) {
        if (nav.querySelector('button[aria-haspopup="menu"]') === null) continue
        if (!Array.from(nav.children).some(child => child.tagName === 'DIV')) continue
        return nav
      }
      return undefined
    }

    /**
     * Invoke each row's own unpin button. A row's primary button is labelled with
     * the panel name; the unpin button's accessible label contains that name, so
     * it is chosen by label rather than by position (trailing content lives inside
     * the primary button and is ignored).
     * @returns how many rows were unpinned this pass.
     */
    function unpinAllRows() {
      const nav = findPanelNav()
      if (nav === undefined) return 0
      let clicked = 0
      for (const row of nav.children) {
        if (row.tagName !== 'DIV') continue
        const buttons = row.querySelectorAll('button')
        if (buttons.length < 2) continue
        const primary = buttons[0]
        const name = primary.getAttribute('aria-label') ?? ''
        if (name === '') continue
        for (let i = 1; i < buttons.length; i += 1) {
          const label = buttons[i].getAttribute('aria-label') ?? ''
          if (label !== '' && label !== name && label.includes(name)) {
            buttons[i].click()
            clicked += 1
            break
          }
        }
      }
      return clicked
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        /** Whether the built-in registration that renders folded rows is present. */
        const hasRowRenderer = () =>
          ctx.slots
            .entriesOfSlot('sidebar.panellist.actions')
            .some(({ options }) => options.id === 'entry-customization')

        // Apply the host's own unpin action as soon as the sidebar is on screen,
        // retrying across renders until it lands (or giving up after a while).
        ctx.effect(() => {
          const startedAt = Date.now()
          let stopped = false
          let lastFoldAt = startedAt
          let observer
          let poll
          let unsubPanels
          const stop = () => {
            if (stopped) return
            stopped = true
            if (observer !== undefined) observer.disconnect()
            if (poll !== undefined) clearInterval(poll)
            if (unsubPanels !== undefined) unsubPanels()
          }
          const attempt = () => {
            if (stopped || !hasRowRenderer()) return
            const now = Date.now()
            if (unpinAllRows() > 0) lastFoldAt = now
            // Keep folding until the panel list has been quiet for a while, so a
            // tab whose plugin registers a moment after load (a later-ordered
            // panel such as dsh-free-search) is collected too. Then stop, so a
            // user's own pin-back afterwards sticks.
            const quietFor = now - Math.max(lastFoldAt, startedAt)
            if ((now - startedAt > 6000 && quietFor > 6000) || now - startedAt > 30000) stop()
          }
          observer = new MutationObserver(attempt)
          observer.observe(document.body, { childList: true, subtree: true })
          // A panel that registers after the first pass re-runs the fold precisely
          // when it is added (the subscription fires before the row paints).
          unsubPanels = ctx.slots.subscribe('sidebar.panellist', () => { setTimeout(attempt, 60) })
          poll = setInterval(attempt, 300)
          attempt()
          return stop
        }, 'sidebar-plugin-fold: unpin plugin panels at load')

        // Fold once per page load; within this session the user's pin-back wins,
        // but the host resets pins on reload, so this runs again next load.
        let folded = false

        // A short drop+fade for the More dropdown itself. The host's shared Menu
        // animates only contextual (right-click) menus, so a normal dropdown
        // appears instantly; this stylesheet animates just the menu that hosts
        // this registration. It is rendered as part of the component and removed
        // when the menu unmounts, and it honors reduced-motion.
        const MENU_DROP_CSS = [
          '[data-dsh-fold-menu] > [role="presentation"] { animation: dsh-fold-menu-in 160ms cubic-bezier(.2, .8, .2, 1); }',
          '@keyframes dsh-fold-menu-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }',
          '@media (prefers-reduced-motion: reduce) { [data-dsh-fold-menu] > [role="presentation"] { animation-duration: 0ms; } }',
        ].join('\n')

        function FoldController(props) {
          const nodeRef = React.useRef(null)
          // Tag the menu surface that contains this row so the stylesheet above
          // targets only the sidebar More menu, not every dropdown in the app.
          React.useLayoutEffect(() => {
            const surface = nodeRef.current ? nodeRef.current.closest('[data-menu-material]') : null
            if (surface === null) return
            surface.setAttribute('data-dsh-fold-menu', '')
            return () => { surface.removeAttribute('data-dsh-fold-menu') }
          }, [])
          // Fallback fold: if the load-time pass could not run yet, unpin every
          // remaining panel the first time the More menu opens.
          React.useLayoutEffect(() => {
            if (folded || !hasRowRenderer() || typeof props.onPinnedChange !== 'function') return
            const entries = props.entries ?? []
            const toFold = entries.filter((entry) => entry.pinned)
            if (toFold.length === 0) return
            folded = true
            for (const entry of toFold) props.onPinnedChange(entry.id, false)
          }, [])
          return React.createElement(React.Fragment, null,
            React.createElement('span', { ref: nodeRef, 'aria-hidden': 'true', style: { display: 'none' } }),
            React.createElement('style', null, MENU_DROP_CSS),
          )
        }

        ctx.slots.inject('sidebar.panellist.actions', () =>
          ctx.slots.register({
            name: 'sidebar.panellist.actions',
            id: 'sidebar-plugin-fold',
          }, FoldController),
        )
      },
    }
  },
})
