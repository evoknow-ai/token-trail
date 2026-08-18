# TokenTrail

**Your AI usage, measured.**

TokenTrail is a local-first Chrome extension for understanding how time, prompts, and estimated tokens turn into useful AI work across multiple platforms.

## Version 0.1

- Tracks active, focused time on supported AI sites
- Counts prompts, characters, words, and estimated prompt tokens
- Groups sessions and prompts by project
- Compares daily, weekly, 30-day, and all-time activity
- Ranks productive sessions using explicit usefulness ratings
- Calculates Token ROI and Time ROI from useful outcomes
- Exports a full JSON archive or spreadsheet-friendly prompt CSV
- Creates a shareable seven-day activity report as a PNG
- Stores prompt text only when explicitly enabled
- Never captures AI answers

## Supported platforms

- ChatGPT
- Claude
- Gemini
- Grok
- Perplexity
- Microsoft Copilot
- Poe
- DeepSeek
- Mistral

Access is restricted to the listed AI domains. TokenTrail does not request `<all_urls>`.

## Token ROI

TokenTrail defines **Token ROI** as useful rated outcomes per 10,000 estimated prompt tokens. It also reports **Time ROI** as useful outcomes per active AI hour.

These are directional productivity signals, not financial measurements. Token estimates cover user prompts only because TokenTrail does not read AI answers.

## Install locally

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select the repository folder containing `manifest.json`.
6. Pin TokenTrail and use a supported AI site normally.

The extension dashboard opens after installation. Use the popup to choose a project and rate the current session.

## Privacy architecture

TokenTrail has no server, account system, analytics SDK, advertisements, or remote code. Records are stored in `chrome.storage.local`, with access restricted to trusted extension contexts. Prompt text storage is off by default.

See [PRIVACY.md](PRIVACY.md) for the complete policy.

## Permissions

- `storage`: saves settings and activity locally in the extension profile.
- `activeTab`: identifies the supported AI platform when the user opens the popup.
- Exact AI host permissions: allow the content script to measure focused activity and prompt submissions only on supported AI sites.

Chrome extension permission guidance: [Declare permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions) and [Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts).

## Development

TokenTrail uses plain HTML, CSS, and JavaScript with Manifest V3. It has no runtime dependencies and no build step.

```bash
npm test
npm run validate
npm run package
```

The packaged extension is written to `dist/TokenTrail-Extension-0.1.0.zip`.

## Credits

Imagined by **Mohammed Kabir**. Built with AI agents.

- [Eat. Sleep. AI.](https://eatsleepai.us)
- [GitHub repository](https://github.com/evoknow-ai/token-trail)

## License

MIT
