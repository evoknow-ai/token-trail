# TokenTrail Privacy Policy

**Effective date:** August 18, 2026  
**Version:** 0.1.0

TokenTrail is a local-first Chrome extension. It does not operate a remote service and does not send personal data, browsing history, prompts, or usage records to its developer or any third party.

## What TokenTrail measures

On supported AI websites only, TokenTrail may store:

- Active time while the page is visible, focused, and recently used
- AI platform name
- Prompt submission time
- Prompt character count and word count
- Estimated prompt token count
- User-created project assignment
- Session usefulness and rating selected by the user
- Prompt text only when the user explicitly enables prompt text storage

Prompt text storage is off by default. Turning it off removes previously saved prompt text from TokenTrail's local records.

## What TokenTrail does not collect

TokenTrail does not collect or store:

- AI-generated answers
- Content from unrelated websites
- Passwords, payment information, messages, or unrelated form data
- Keystroke logs
- Advertising identifiers
- Device fingerprinting data
- Account credentials

## Storage and retention

Data is stored in `chrome.storage.local` inside the user's Chrome profile. TokenTrail has no cloud database or synchronization service.

The extension limits detailed history to the most recent 2,000 sessions and 2,500 prompt records. Daily aggregates older than two years may be removed automatically. The user can erase usage history at any time from Settings.

## Exports and sharing

TokenTrail creates an export only after the user clicks an export or share control. JSON and CSV files may contain locally stored prompt text if the user previously enabled that setting. The weekly PNG report contains aggregate statistics and does not include prompt text.

After an export is created, the user controls where the file is stored or shared.

## Permissions

TokenTrail requests:

- `storage` to save local settings and activity records
- `activeTab` to identify the supported AI site shown in the current tab when the extension popup is opened
- Access to a fixed list of supported AI domains so it can measure focused activity and detect prompt submissions

TokenTrail does not request access to all websites.

## Network activity

TokenTrail contains no analytics, advertising, telemetry, or remote-code calls. It does not transmit locally stored records.

## User control

Users can pause all tracking, pause prompt metadata tracking, control prompt text storage, export their records, or erase usage history from the dashboard.

## Changes

Material privacy changes will be documented in the changelog and reflected by a new effective date in this policy.

## Contact

Project repository: <https://github.com/evoknow-ai/token-trail>
