---
name: human-demo-recorder
description: Record natural, human-like software and web app walkthrough demo videos on macOS using OS-level native CoreGraphics mouse and keyboard (OsHumanCursor), reading-time-synchronized proportional subtitle pacing, text selection (click-and-drag) with Cmd+C/Cmd+V, expressive circling/underlining gestures, organic non-uniform pacing, and ffmpeg avfoundation dual MP4 encoding (clean dubbing MP4 plus native Swift floating rounded-pill subtitle MP4, SRT, and narration script). Use whenever the user asks to record a software demo video, product walkthrough, real-browser demo, natural human cursor video, or a clean video ready for voiceover dubbing.
allowed-tools: client
---
# Human Demo Recorder

Record authentic, human-like software and real-browser walkthrough demos on macOS using the standalone OS-level toolkit at `/Users/mac/Code/tools/human-demo-recorder` (`himanusia/human-demo-recorder`), producing both a 100% clean dubbing MP4 and a subtitled MP4 with floating rounded-pill captions.

## When to Use

- The user asks to record a walkthrough, product demo, or tutorial video of any web app, SaaS dashboard, local tool, or desktop workflow.
- The user wants real OS-level mouse and keyboard interaction with zero automation tells (native macOS pointer, native dropdowns, text selection, and real `Cmd+C`/`Cmd+V`).
- The user wants both a clean video for voiceover dubbing and a subtitled version with natural floating rounded-pill captions (no black bar) paced proportionally to human reading speed.

## Core Principles

- **Keep recording scripts outside the target app repo.** Store reusable modules in `/Users/mac/Code/tools/human-demo-recorder` and place only final deliverables (`.mp4`, `.srt`, `demo-narasi.md`) in the target project folder when requested.
- **Full OS-level native cursor and keyboard (`OsHumanCursor`).** Drive the real macOS cursor and keyboard via CoreGraphics (`src/os-input.swift`), launch Chromium with `ignoreDefaultArgs: ['--enable-automation']` and disabled Chrome Password Manager (`credentials_enable_service: false`, `profile.password_manager_enabled: false`, `--disable-save-password-bubble`) so neither an automation banner nor a "Save password?" popup ever appears, and capture with `-capture_cursor 1` in `ffmpeg`.
- **Reading-time-synchronized proportional pacing (`CueTracker` + `readingDurationMs`):**
  - Wrap every narrated beat with `const end = tracker.start('...')` and `await end(hc)` (not synchronous `end()`).
  - `CueTracker` computes natural reading time (~138 WPM, minimum `2800ms`, plus `750ms` breathing pad) and holds with `hc.idleWander(remaining)` whenever the UI action finishes early, ensuring no subtitle disappears before the viewer or dubber finishes reading it.
  - Split long multi-step beats into 2 focused cues so no single subtitle stays frozen for 30+ seconds.
- **Natural, non-uniform pacing and expressive gestures:**
  - Use log-normal `humanDelay()` so click holds, hovers, and pauses feel organic and never uniform.
  - Use `hc.selectNativeDropdown()` for `<select>` controls, clicking the target macOS `NSMenu` row directly rather than relying on flaky Return/Escape keys.
  - Center-scroll near-bottom elements before clicking so OS clicks never hit the macOS Dock zone.
  - Use `hc.selectText(locator, { copy: true })` to visibly highlight key values and press real `Cmd+C`, paired with `hc.paste()` (real `Cmd+V`) for codes, IDs, URLs, or tokens. Mask sensitive fields via CSS `-webkit-text-security: disc` when needed (avoiding `<input type="password">` prompts).
  - Reserve `hc.type()` for short human-typed inputs (such as search queries, form fields, or validation tests).
  - Use `hc.circleElement()`, `hc.underlineElement()`, and `hc.idleWander()` (mixing natural stillness with subtle drifts) while narrating key UI elements.
- **Keep the user's real browser untouched.** Always launch headed Chromium with an isolated `/tmp` profile directory and clean demo accounts/data.

## Steps

1. **Prepare the local app and runtime.** Verify the target app is running. Run Playwright/Chromium, the compiled Swift OS input driver (`src/os-input.swift`), and `ffmpeg` (`avfoundation`) outside the macOS sandbox via Orca (`orca-bridge`) where Accessibility (`AXIsProcessTrusted() == true`) and Screen Recording permissions are active.

2. **Import core modules from `/Users/mac/Code/tools/human-demo-recorder/src/index.mjs`:**
   - Cursor & input: `OsHumanCursor`, `humanDelay` (`start()`, `stop()`, `click()`, `switchTab()`, `selectNativeDropdown()`, `selectText()`, `paste()`, `type()`, `circleElement()`, `underlineElement()`, `idleWander()`, `smoothScroll()`).
   - Recording & encoding: `CueTracker`, `readingDurationMs`, `detectScreenIndex()`, `startScreenRecording({ screenIndex: 'auto', captureCursor: true })`, `stopScreenRecording()`, `encodeDualMp4()`.
   - Optional extension helpers (only when the target app uses browser extensions such as Web3 wallets): see `src/metamask.mjs` for isolated extension onboarding and side-panel interactions.

3. **Finish pre-recording setup before starting `ffmpeg`.** Launch the isolated browser, sign in or seed demo state, close any extra setup tabs so only the clean app window remains, then call `startScreenRecording()`.

4. **Record in calm, proportionally paced beats.** Wrap each beat with `const end = tracker.start('...')` and `await end(hc)`. Keep narration conversational, explain both what is clicked and why, and avoid em-dashes, en-dashes, or semicolons in Indonesian voiceover scripts.

5. **Encode dual outputs, audit SRT WPM, and visually inspect.** Call `tracker.writeSrt()`, `tracker.writeNarrationMarkdown()`, and `encodeDualMp4()` (which automatically uses the native macOS Swift AppKit rounded-pill renderer `src/render-subs.swift` + `ffmpeg overlay` when `ffmpeg` lacks `libass`). Audit the generated `.srt` to confirm zero `TOO_FAST` cues (>170 WPM), then extract QA frames from both MP4s and visually inspect them to confirm:
   - Native macOS cursor is captured cleanly with zero automation banner and zero browser password prompts.
   - Interactions, dropdowns, scrolling, and text selection look natural.
   - Floating rounded-pill subtitles sit cleanly in the lower margin with no dedicated black bar, and the clean MP4 has zero subtitles.
   - No real secrets or tokens leaked on screen.

6. **Re-sync after user dubbing (when requested).** When the user sends recorded voiceover audio, align `demo-walkthrough.srt` timestamps to the audio and re-burn `demo-walkthrough.mp4` from `demo-walkthrough-clean.mp4` plus the user's audio track.

## Gotchas

- **Never hardcode `avfoundation` screen index `0`.** On macOS, `[0]` is often FaceTime HD Camera. Always use `screenIndex: 'auto'` (`detectScreenIndex()`) to resolve `[N] Capture screen 0`.
- **Web viewport origin with side panel open:** Chrome aligns the web viewport flush-left (`chromeLeft = 0`) even when a right-side extension or DevTools panel is open. Never use `(outerW - innerW) / 2` for `ox`.
- **Retina display cropping:** On macOS Retina displays (`retinaScale = 2`), multiply `--window-position` and `--window-size` by 2 in the `ffmpeg` `crop` filter, then `scale` back to logical resolution (e.g. `1440x960`) with `lanczos`.
