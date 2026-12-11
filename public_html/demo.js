// Scripted product demo. Selects existing recordings from the shared manifest.
(function () {
  "use strict"

  const root = document.getElementById("try")
  if (!root) return

  const samples = window.TickerPodSamples
  const picker = root.querySelector("[data-demo-picker]")
  const search = root.querySelector("#demo-search")
  const count = root.querySelector("[data-demo-count]")
  const chips = root.querySelector("[data-demo-chips]")
  const empty = root.querySelector("[data-demo-empty]")
  const next = root.querySelector("[data-demo-continue]")
  const research = root.querySelector("[data-demo-research]")
  const result = root.querySelector("[data-demo-result]")
  const status = root.querySelector("[data-demo-status]")
  const steps = root.querySelector(".demo-steps").children
  const playback = samples.bindPlayback(result, result.querySelector("audio"), "This sample could not be played.")
  const selected = new Set()
  const popularTickers = [
    "AAPL", "ABBV", "AMD", "AMZN", "AVGO", "BAC", "BRK.B", "CAT", "COST", "CVX",
    "DIS", "GE", "GOOGL", "HD", "IBM", "INTC", "JNJ", "JPM", "KO", "LLY",
    "MCD", "META", "MSFT", "NFLX", "NVDA", "ORCL", "PEP", "PG", "TSLA", "UNH",
    "V", "WMT", "XOM",
  ]
  let episodes = []
  let timer
  let entryFocus = search

  for (const link of document.querySelectorAll('a[href="#try"]')) {
    link.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      requestAnimationFrame(function () {
        if (window.location.hash === "#try") entryFocus.focus()
      })
    })
  }

  samples.loadEpisodes().then(function (manifest) {
    episodes = manifest
    const tickers = new Set(popularTickers)
    for (const episode of episodes) {
      for (const ticker of episode.tickers || []) tickers.add(ticker)
    }

    for (const ticker of Array.from(tickers).sort()) {
      const chip = document.createElement("button")
      chip.type = "button"
      chip.textContent = ticker
      chip.setAttribute("aria-pressed", "false")
      chip.addEventListener("click", function () {
        if (selected.has(ticker)) selected.delete(ticker)
        else selected.add(ticker)
        chip.setAttribute("aria-pressed", String(selected.has(ticker)))
        count.textContent = selected.size + " selected"
        next.disabled = selected.size < 3 || selected.size > 10
      })
      chips.appendChild(chip)
    }
    search.addEventListener("input", filterTickers)
    filterTickers()
  }).catch(function () {
    root.querySelector("[data-demo-load-error]").hidden = false
  })

  function filterTickers() {
    const query = search.value.trim().toUpperCase()
    let hasMatch = false
    for (const chip of chips.children) {
      chip.hidden = !chip.textContent.includes(query)
      if (!chip.hidden) hasMatch = true
    }
    empty.hidden = hasMatch
  }

  function markCurrentStep(step) {
    root.querySelector('.demo-steps [aria-current="step"]').removeAttribute("aria-current")
    steps[step - 1].setAttribute("aria-current", "step")
  }

  next.addEventListener("click", function () {
    if (next.disabled) return
    picker.hidden = true
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      showResult()
      return
    }
    research.querySelector("[data-demo-picked]").textContent = Array.from(selected).join(", ")
    research.hidden = false
    markCurrentStep(2)
    status.textContent = "Research step started."
    entryFocus = research.querySelector("h3")
    entryFocus.focus()
    timer = setTimeout(showResult, 3000)
  })
  research.querySelector("[data-demo-skip]").addEventListener("click", showResult)

  function showResult() {
    clearTimeout(timer)
    const picks = Array.from(selected)
    let best
    for (const episode of episodes) {
      const tickers = episode.tickers || []
      const covered = picks.filter(function (ticker) { return tickers.includes(ticker) })
      if (!best || covered.length > best.covered.length ||
          (covered.length === best.covered.length && episode.recorded > best.episode.recorded)) {
        best = { episode, covered }
      }
    }

    const uncovered = picks.filter(function (ticker) { return !best.covered.includes(ticker) })
    const heading = result.querySelector("[data-demo-title]")
    heading.textContent = best.episode.title
    const date = samples.formatDate(best.episode.recorded)
    result.querySelector("[data-demo-note]").textContent =
      "This is a sample recorded on " + date + ". The app builds a new briefing from the stocks you choose."
    result.querySelector("[data-demo-covered]").textContent = best.covered.join(", ") || "None"
    result.querySelector("[data-demo-uncovered]").textContent = uncovered.join(", ") || "None"
    playback.select(best.episode.file, false)
    research.hidden = true
    result.hidden = false
    markCurrentStep(3)
    status.textContent = "Sample briefing ready."
    entryFocus = heading
    entryFocus.focus()
  }
})()
