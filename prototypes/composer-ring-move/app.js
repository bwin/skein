/* Composer ring move prototype. Plain JS, no imports, no network.
   One ring node (#ring) lives in the stage, outside both layers. It is never
   re-parented. Each layer has an empty 18px slot; the ring is positioned over the
   visible layer's slot with a transform. */
(function () {
  'use strict'

  var BASE_MS = 160 // composer-dock.css: every fold/expand transition is 160ms
  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)' // --v07-ease

  var $ = function (id) { return document.getElementById(id) }
  var stage = $('stage'), card = $('card'), ring = $('ring')
  var miniLayer = $('mini-layer'), fullLayer = $('full-layer')
  var mini = $('mini'), miniText = $('mini-text'), input = $('input')
  var attach = $('attach'), model = $('model'), send = $('send')
  var popover = ring.querySelector('.ring-popover')
  var toggleBtn = $('toggle'), slowBox = $('slow')
  var slots = {
    compact: document.querySelector('[data-slot="compact"]'),
    expanded: document.querySelector('[data-slot="expanded"]')
  }
  var reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  var state = 'expanded'
  var variant = 'slide'
  var heights = { compact: 42, expanded: 0 }
  var pos = { compact: { x: 0, y: 0 }, expanded: { x: 0, y: 0 } }
  var anim = null

  function slow() { return slowBox.checked && !reduceQuery.matches ? 5 : 1 }
  function duration() { return BASE_MS * slow() }
  function tr(p) { return 'translate(' + p.x + 'px,' + p.y + 'px)' }

  function applyState(next) {
    var compact = next === 'compact'
    card.classList.toggle('is-compact', compact)
    card.classList.toggle('is-expanded', !compact)
    card.style.height = heights[next] + 'px'
    // The hidden layer is inert at once (as the real layer's aria-hidden and tabIndex -1).
    miniLayer.inert = !compact
    fullLayer.inert = compact
    miniLayer.setAttribute('aria-hidden', String(!compact))
    fullLayer.setAttribute('aria-hidden', String(compact))
    mini.setAttribute('aria-expanded', String(!compact))
    mini.tabIndex = compact ? 0 : -1
    $('r-state').textContent = next
  }

  // Read both slots at rest (transitions off) and store their stage coordinates.
  function measure() {
    var keep = state
    card.classList.add('no-anim')
    heights.expanded = fullLayer.offsetHeight
    ;['compact', 'expanded'].forEach(function (s) {
      applyState(s)
      var r = slots[s].getBoundingClientRect(), o = stage.getBoundingClientRect()
      pos[s] = { x: Math.round((r.left - o.left) * 100) / 100, y: Math.round((r.top - o.top) * 100) / 100 }
    })
    applyState(keep)
    void card.offsetHeight
    card.classList.remove('no-anim')
  }

  function placeRing() { ring.style.transform = tr(pos[state]) }

  function ringPos() {
    var r = ring.getBoundingClientRect(), o = stage.getBoundingClientRect()
    return { x: r.left - o.left, y: r.top - o.top }
  }

  function setState(next) {
    if (next === state) return
    var from = ringPos() // current rendered position, also correct mid-animation
    var op = parseFloat(getComputedStyle(ring).opacity)
    if (anim) { anim.cancel(); anim = null }
    state = next
    applyState(next)
    var to = pos[next]
    ring.style.transform = tr(to) // final position is set at once; the animation only decorates it
    if (reduceQuery.matches) return
    var dur = duration()
    if (variant === 'slide') {
      // FLIP: invert to the old slot, play to the new one.
      anim = ring.animate(
        [{ transform: tr(from) }, { transform: tr(to) }],
        { duration: dur, easing: EASE }
      )
    } else {
      // Fade: fade out at the old slot (first half), jump, fade in at the new slot (second half).
      anim = ring.animate(
        [
          { opacity: op, transform: tr(from), offset: 0 },
          { opacity: 0, transform: tr(from), offset: 0.5 },
          { opacity: 0, transform: tr(to), offset: 0.5 },
          { opacity: 1, transform: tr(to), offset: 1 }
        ],
        { duration: dur, easing: 'linear' }
      )
    }
    var mine = anim
    mine.onfinish = mine.oncancel = function () { if (anim === mine) anim = null }
  }

  function setVariant(v) {
    variant = v
    var radio = document.querySelector('input[name="variant"][value="' + v + '"]')
    if (radio) radio.checked = true
  }

  function applySlow() {
    document.documentElement.style.setProperty('--dur', duration() + 'ms')
    $('r-dur').textContent = (reduceQuery.matches ? 0 : duration()) + ' ms'
    $('r-motion').textContent = reduceQuery.matches ? 'reduced (no animation)' : (slow() > 1 ? 'slow x5' : 'full')
  }

  function refreshMini() {
    var t = input.value.replace(/\s+/g, ' ').trim()
    var has = t.length > 0
    miniText.textContent = has ? (t.length > 80 ? t.slice(-80) : t) : 'Message the session'
    mini.classList.toggle('is-placeholder', !has)
  }

  // Tab order: DOM order is ring, mini layer, full layer. The expanded card needs
  // prompt, ring, attach, model, send, so Tab is routed by the visual order below.
  function visualOrder() {
    return state === 'compact' ? [ring, mini] : [input, ring, attach, model, send]
  }
  stage.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return
    var list = visualOrder()
    var i = list.indexOf(document.activeElement)
    if (i < 0) return
    var j = i + (e.shiftKey ? -1 : 1)
    if (list[j]) { e.preventDefault(); list[j].focus(); return }
    // Leaving the composer: park focus on the DOM edge so the native Tab exits cleanly.
    var dom = list.slice().sort(function (a, b) {
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    })
    ;(e.shiftKey ? dom[0] : dom[dom.length - 1]).focus()
  })

  // Entering the composer by keyboard from outside: DOM order puts the ring first, but the
  // visual first stop depends on the state. Redirect to the visual edge, by direction.
  var tabbing = false
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab') tabbing = true }, true)
  document.addEventListener('pointerdown', function () { tabbing = false }, true)
  stage.addEventListener('focusin', function (e) {
    var from = e.relatedTarget
    var wasTab = tabbing
    tabbing = false
    if (!wasTab || !from || stage.contains(from)) return
    var list = visualOrder()
    var forward = !!(from.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING)
    var edge = forward ? list[0] : list[list.length - 1]
    if (e.target !== edge) edge.focus()
  })

  // Ring popover (survives fold/expand because the node does).
  function setPopover(open) {
    popover.hidden = !open
    ring.setAttribute('aria-expanded', String(open))
  }
  ring.addEventListener('click', function () { setPopover(popover.hidden) })
  ring.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !popover.hidden) { e.stopPropagation(); setPopover(false) }
  })
  document.addEventListener('pointerdown', function (e) {
    if (!popover.hidden && !(e.target.closest && e.target.closest('#stage, .controls'))) setPopover(false)
  })

  // Fold / expand
  mini.addEventListener('click', function () { setState('expanded'); input.focus() })
  toggleBtn.addEventListener('click', function () { setState(state === 'compact' ? 'expanded' : 'compact') })
  input.addEventListener('input', refreshMini)
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); setState('compact'); mini.focus() }
  })
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    var t = e.target
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' && t.type === 'text')) return
    if (e.key === 'e' || e.key === 'E') { e.preventDefault(); setState(state === 'compact' ? 'expanded' : 'compact') }
    if (e.key === 'v' || e.key === 'V') { e.preventDefault(); setVariant(variant === 'slide' ? 'fade' : 'slide') }
  })
  Array.prototype.forEach.call(document.querySelectorAll('input[name="variant"]'), function (r) {
    r.addEventListener('change', function () { if (r.checked) variant = r.value })
  })
  slowBox.addEventListener('change', applySlow)
  reduceQuery.addEventListener('change', applySlow)

  function layout() {
    if (anim) { anim.cancel(); anim = null }
    measure()
    placeRing()
  }
  window.addEventListener('resize', layout)

  // Live node count for the readout.
  function tick() {
    $('r-count').textContent = String(document.querySelectorAll('[data-context-ring]').length)
    requestAnimationFrame(tick)
  }

  applyState(state)
  refreshMini()
  applySlow()
  layout()
  tick()
})()
