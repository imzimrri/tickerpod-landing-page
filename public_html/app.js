// TickerPod homepage: the sample player and the signup form. No dependencies.
(function () {
  "use strict"

  // Both homepage players use the same static manifest and playback controls.
  var manifestRequest
  function loadEpisodes() {
    if (!manifestRequest) {
      manifestRequest = fetch("episodes/manifest.json")
        .then(function (response) {
          if (!response.ok) throw new Error("manifest " + response.status)
          return response.json()
        })
        .then(function (data) {
          var episodes = (data.episodes || []).filter(function (episode) {
            return episode && episode.file && episode.title
          })
          if (!episodes.length) throw new Error("no episodes")
          return episodes
        })
    }
    return manifestRequest
  }

  function formatDate(iso) {
    var parts = String(iso || "").split("-")
    if (parts.length !== 3) return ""
    var date = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2]))
    return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
  }
  function formatTime(seconds) {
    if (!isFinite(seconds)) return "0:00"
    var m = Math.floor(seconds / 60)
    var s = Math.floor(seconds % 60)
    return m + ":" + (s < 10 ? "0" : "") + s
  }

  function bindPlayback(root, audio, errorMessage) {
    var els = {
      play: root.querySelector("[data-play]"),
      back: root.querySelector("[data-back]"),
      forward: root.querySelector("[data-forward]"),
      speed: root.querySelector("[data-speed]"),
      seek: root.querySelector("[data-seek]"),
      now: root.querySelector("[data-now]"),
      total: root.querySelector("[data-total]"),
      error: root.querySelector("[data-playback-error]"),
    }
    var speeds = [1, 1.25, 1.5, 2, 0.75]
    var speedIndex = 0
    audio.preload = "metadata"

    function select(file, autoplay) {
      audio.pause()
      audio.src = file
      audio.playbackRate = speeds[speedIndex]
      els.error.hidden = true
      els.seek.value = 0
      els.now.textContent = "0:00"
      els.total.textContent = "0:00"
      setPlaying(false)
      if (autoplay) audio.play().catch(function () {})
    }

    function setPlaying(isPlaying) {
      els.play.textContent = isPlaying ? "Pause" : "Play"
      els.play.setAttribute("aria-pressed", isPlaying ? "true" : "false")
    }

    els.play.addEventListener("click", function () {
      if (audio.paused) audio.play().catch(function () {})
      else audio.pause()
    })
    if (els.back) els.back.addEventListener("click", function () { audio.currentTime = Math.max(0, audio.currentTime - 10) })
    if (els.forward) els.forward.addEventListener("click", function () {
      audio.currentTime = Math.min(audio.duration || audio.currentTime + 10, audio.currentTime + 10)
    })
    els.speed.addEventListener("click", function () {
      speedIndex = (speedIndex + 1) % speeds.length
      audio.playbackRate = speeds[speedIndex]
      els.speed.textContent = speeds[speedIndex] + "x"
    })
    els.seek.addEventListener("input", function () {
      if (audio.duration) audio.currentTime = (els.seek.value / 1000) * audio.duration
    })
    audio.addEventListener("play", function () { setPlaying(true) })
    audio.addEventListener("pause", function () { setPlaying(false) })
    audio.addEventListener("ended", function () { setPlaying(false) })
    audio.addEventListener("loadedmetadata", function () { els.total.textContent = formatTime(audio.duration) })
    audio.addEventListener("timeupdate", function () {
      els.now.textContent = formatTime(audio.currentTime)
      if (audio.duration) els.seek.value = Math.round((audio.currentTime / audio.duration) * 1000)
    })
    audio.addEventListener("error", function () {
      els.error.hidden = false
      els.error.textContent = errorMessage
    })

    return { select: select }
  }

  window.TickerPodSamples = {
    loadEpisodes: loadEpisodes,
    formatDate: formatDate,
    bindPlayback: bindPlayback,
  }

  // ---------- Sample player ----------
  var player = document.getElementById("player")
  if (player) initPlayer(player)

  function initPlayer(root) {
    var els = {
      tag: root.querySelector("[data-ep-tag]"),
      title: root.querySelector("[data-ep-title]"),
      meta: root.querySelector("[data-ep-meta]"),
      desc: root.querySelector("[data-ep-desc]"),
      chips: root.querySelector("[data-ep-chips]"),
      list: root.querySelector("[data-list]"),
      error: root.querySelector("[data-error]"),
    }
    var playback = bindPlayback(root, new Audio(), "This sample could not be played. Please try another one.")
    var episodes = []
    var todayIndex = 0

    loadEpisodes()
      .then(function (samples) {
        episodes = samples
        todayIndex = pickForToday(episodes.length, new Date())
        buildList()
        select(todayIndex, false)
      })
      .catch(function () {
        els.error.hidden = false
        els.error.textContent = "The sample briefings could not be loaded right now. Please try again later."
        root.classList.add("is-empty")
      })

    // The same visitor-local day gives the same episode; it moves on at local midnight.
    function pickForToday(count, now) {
      var dayNumber = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000)
      return ((dayNumber % count) + count) % count
    }
    window.__pickForToday = pickForToday

    function buildList() {
      els.list.innerHTML = ""
      episodes.forEach(function (episode, index) {
        var item = document.createElement("li")
        var button = document.createElement("button")
        button.type = "button"
        var strong = document.createElement("strong")
        strong.textContent = episode.title
        var small = document.createElement("small")
        small.textContent = "Recorded " + formatDate(episode.recorded) + (index === todayIndex ? " · Today's sample" : "")
        button.appendChild(strong)
        button.appendChild(small)
        button.addEventListener("click", function () { select(index, true) })
        item.appendChild(button)
        els.list.appendChild(item)
      })
    }

    function select(index, autoplay) {
      var episode = episodes[index]
      els.tag.textContent = index === todayIndex ? "Today's sample" : "Sample"
      els.title.textContent = episode.title
      els.meta.textContent = "Sample briefing · recorded " + formatDate(episode.recorded)
      els.desc.textContent = episode.description || ""
      els.chips.innerHTML = ""
      ;(episode.tickers || []).forEach(function (ticker) {
        var chip = document.createElement("li")
        chip.textContent = ticker
        els.chips.appendChild(chip)
      })
      playback.select(episode.file, autoplay)
      Array.prototype.forEach.call(els.list.querySelectorAll("button"), function (button, i) {
        if (i === index) button.setAttribute("aria-current", "true")
        else button.removeAttribute("aria-current")
      })
    }
  }

  // ---------- Signup form ----------
  var form = document.getElementById("signup-form")
  if (form) {
    var message = document.getElementById("signup-message")
    var button = document.getElementById("signup-submit")
    var shownAt = Date.now()
    var clearTimer

    // Errors fade after 5 seconds; a success message stays.
    function say(text, isError) {
      clearTimeout(clearTimer)
      message.textContent = text
      if (isError) {
        clearTimer = setTimeout(function () { message.textContent = "" }, 5000)
      }
    }
    form.addEventListener("input", function () {
      clearTimeout(clearTimer)
      message.textContent = ""
    })
    form.addEventListener("submit", function (event) {
      event.preventDefault()
      var email = form.email.value.trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        say("Please enter a valid email address.", true)
        form.email.focus()
        return
      }
      button.disabled = true
      say("Saving...", false)
      fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email,
          firstName: form.firstName.value.trim(),
          company: form.company.value,
          elapsedMs: Date.now() - shownAt,
        }),
      })
        .then(function (response) {
          // The firewall's own blocks are plain text, not JSON
          return response.json().catch(function () { return {} }).then(function (data) {
            if (response.status === 429 && !data.message) {
              data.message = "Too many signups right now. Please try again in a minute."
            }
            return { ok: response.ok, data: data }
          })
        })
        .then(function (result) {
          say(result.data.message || "Something went wrong. Please try again.", !result.ok)
          if (result.ok) form.reset()
          button.disabled = false
        })
        .catch(function () {
          say("Network problem. Please try again.", true)
          button.disabled = false
        })
    })
  }
})()
