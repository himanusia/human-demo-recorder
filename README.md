# human-demo-recorder

Reusable macOS toolkit for recording 100% authentic, human-like browser and MetaMask walkthrough demos using **OS-level native CoreGraphics mouse & keyboard (`OsHumanCursor`)**, Playwright, `ffmpeg` (`avfoundation` with `-capture_cursor 1`), and dual-output MP4 encoding.

## Features

- **Native macOS OS-Level Cursor & Keyboard (`OsHumanCursor` + `src/os-input.swift`)**:
  - Drives the real macOS cursor and keyboard via CoreGraphics `CGEvent` (zero fake SVG cursor overlays, zero Chrome automation infobar).
  - Non-uniform log-normal human pacing (organic reaction times, variable click hold, natural hesitation).
  - Real native `<select>` dropdown interaction (`selectNativeDropdown`: real mouse click + `ArrowDown` + `Return`).
  - Real click-and-drag text blocking/highlighting (`selectText`) and authentic `Cmd+C` / `Cmd+V` copy-paste (`paste`).
  - Expressive narration gestures: `circleElement()`, `underlineElement()`, `smoothScroll()`, and organic `idleWander()` (mixing natural stillness with lazy drifts).
- **MetaMask v13+ Side-Panel Helper (`src/metamask.mjs`)**:
  - Pre-pins the MetaMask fox icon in Chrome's top-right toolbar and launches with `ignoreDefaultArgs: ['--enable-automation']`.
  - Fast account switching via Chrome's real right-side MetaMask side panel (`switchMetaMaskAccountViaSidePanel`) without leaving the app tab.
  - Isolated dummy profile onboarding with fresh random mnemonic and EIP-2255 permission revocation.
- **Dual MP4 Output (`src/subtitle-encoder.mjs`)**:
  - Auto-detects macOS `avfoundation` `"Capture screen 0"` index (never captures webcam).
  - `*-clean.mp4`: 100% clean video with native cursor and no subtitles, ready for voiceover dubbing.
  - `*.mp4`: Same video with natural floating bottom-center subtitles (translucent pill over lower margin, no black bar).
  - `*.srt` + `*-narasi.md`: Timestamped subtitles and conversational narration script.

## Requirements

- macOS with Accessibility + Screen Recording permission for your runner (e.g. Orca / Terminal)
- Swift compiler (`swiftc`), Node.js 18+, `playwright`, `ethers`, `ffmpeg`
