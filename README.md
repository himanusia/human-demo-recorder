# human-demo-recorder

Reusable macOS toolkit for recording natural, human-like browser and MetaMask walkthrough demos using Playwright, `ffmpeg` (`avfoundation`), and dual-output MP4 encoding.

## Features

- **Always-visible natural cursor (`HumanCursor`)**: Cubic Bezier curved paths with Fitts's Law velocity easing, subtle overshoot on long travel, pre-click hover hesitation, click press + ripple animation, and cross-page persistence via `context.addInitScript`.
- **Natural pacing**:
  - `switchTab()` adds pre-hover hesitation, visible click ripple, and post-landing settle pause so tab switching feels calm and readable.
  - `paste()` simulates realistic copy-paste (`Cmd+V`) for tokens, ticket codes, hashes, and keys (with optional `maskPassword: true` so secrets never leak on screen).
  - `type()` simulates human keystroke jitter for short typed inputs.
- **MetaMask v13+ Playwright helper**: Isolated dummy profile onboarding (fresh random mnemonic to avoid Profile Sync hangs), multi-account import, EIP-2255 `wallet_revokePermissions` on account switch, and visible `HumanCursor` clicks inside MetaMask popups and account dropdowns.
- **Dual MP4 output**:
  - `*-clean.mp4`: 100% clean browser video without subtitles or black bars, ready for voiceover dubbing.
  - `*.mp4`: Same video with natural floating bottom-center subtitles (translucent pill over the lower margin, no dedicated black bar).
  - `*.srt` + `*-narasi.md`: Timestamped subtitles and conversational voiceover script.

## Quick Start

```js
import {
  HumanCursor,
  CueTracker,
  startScreenRecording,
  stopScreenRecording,
  encodeDualMp4,
} from 'human-demo-recorder';
```

See `examples/sss-did-metamask.mjs` for a complete 8-beat real-browser + MetaMask walkthrough script.

## Requirements

- macOS with Screen Recording permission for your terminal/runner
- Node.js 18+, `playwright`, `ethers`
- `ffmpeg` (Homebrew `/opt/homebrew/bin/ffmpeg`)
