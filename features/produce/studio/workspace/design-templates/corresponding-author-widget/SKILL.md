---
name: "corresponding-author-widget"
description: |
  Self-contained floating contact widget for corresponding authors — welcome
  screen, ORCID/email links, office-hours booking button, and message input.
  Single HTML file, zero dependencies. Legacy triggers "contact widget" and
  "chat widget" still match.
triggers:
  - "corresponding author widget"
  - "author contact widget"
  - "lab contact widget"
  - "researcher contact"
  - "contact widget"
  - "chat widget"
  - "floating chat"
  - "live chat widget"

od:
  mode: "prototype"
  platform: "desktop"
  scenario: "science"
  preview:
    type: "html"
    entry: "example.html"
    width: 420
    height: 640
    reload: "debounce-300"
  design_system:
    requires: false
  inputs:
    - name: primary_color
      type: string
      default: "#4F7CFF"
    - name: agent_name
      type: string
      default: "Dr. Chen"
    - name: greeting
      type: string
      default: "Questions about our preprint or data? Reach out here."
    - name: is_available
      type: boolean
      default: true
    - name: social_telegram
      type: string
      default: ""
    - name: social_whatsapp
      type: string
      default: ""
    - name: social_instagram
      type: string
      default: ""
    - name: meeting_url
      type: string
      default: ""
    - name: offline_message
      type: string
      default: "I'm away from email this week. Leave a message and I'll reply when I'm back."
  outputs:
    primary: example.html
  example_prompt: |
    Create a corresponding-author contact widget for a neuroscience lab site.
    Primary color #4F7CFF, name 'Dr. Rivera', greeting about our hippocampal
    replay preprint, show ORCID-style email link and office-hours booking URL.
---

# Corresponding Author Contact Widget

## What this skill produces

A single self-contained HTML file with a floating contact widget that includes:

1. **Chat bubble** — fixed bottom-right circular button, opens/closes the panel
2. **Welcome home screen** — author avatar + name + availability status + greeting message
3. **Message input** — text field with emoji/send icons (UI only; wire to your own backend)
4. **Contact links** — row of circular icons (email, ORCID, institutional profile, Slack — only the ones the user provides)
5. **Office-hours card** — optional "Book office hours" entry with calendar icon, links to user-provided URL (Calendly, institutional scheduler, etc.)
6. **Offline form** — fallback contact form (name, email, message) when `is_available=false`
7. **Mobile responsive** — full-width on small viewports

Output is **pure front-end**. No tracking, no phone-home, no required external services. Works offline once loaded.

## Design direction

Clean, minimal academic aesthetic. Looks like a real lab contact surface, not a toy demo:

- **Typography:** Inter (Google Fonts), 14px base, semi-bold headings
- **Colors:** A single user-chosen `primary_color` drives the bubble, avatar, send button, and accent. Everything else is a neutral slate palette (`#1e293b` / `#64748b` / `#f1f5f9`). **No purple gradients, no glassmorphism, no AI-style rainbow accents.**
- **Radius:** 16px on cards, full-round on bubble and avatars
- **Shadows:** Subtle `0 8px 32px rgba(0,0,0,0.12)` on the widget panel, `0 4px 12px` on bubble
- **Spacing:** 16px internal padding, 12px gaps between elements
- **States:** Hover darkens buttons ~5%, active scales bubble 0.95

## Inputs

The skill accepts these parameters from the user:

| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `primary_color` | color | `#4F7CFF` | Drives bubble, header, send button, accents |
| `agent_name` | string | `Dr. Chen` | Corresponding author name in header |
| `greeting` | string | `Questions about our preprint or data? Reach out here.` | Subtitle in header |
| `is_available` | boolean | `true` | Online status; `false` shows offline form |
| `social_telegram` | string | _(empty)_ | Telegram link — omitted if empty |
| `social_whatsapp` | string | _(empty)_ | WhatsApp link — omitted if empty |
| `social_instagram` | string | _(empty)_ | Instagram link — omitted if empty |
| `meeting_url` | string | _(empty)_ | Office-hours booking URL — omitted if empty |
| `offline_message` | string | `I'm away from email this week. Leave a message and I'll reply when I'm back.` | Shown when `is_available=false` |

## Workflow

1. Ask the user for: primary color, author name, greeting text, online/offline state, which contact links to show, optional office-hours URL
2. Generate one HTML file with all provided values inlined as literals (no template engine, no `{{ }}` placeholders in the output)
3. Open the widget panel by default on first paint so the preview is useful
4. **Do not** add any `<script src="…">` pointing to third-party SDKs unless the user explicitly asks for backend integration. The output must run from disk with zero network calls beyond the Google Fonts CSS.

## Backend integration (optional, user-driven only)

The generated widget is a UI artifact and ships **zero vendor code by default**. The bubble, panel, contact links, and office-hours button all work out of the box without any backend. Only the message input needs wiring if the user wants two-way conversations.

If the user explicitly asks to wire the message input to a real backend, offer these in order of escalating commitment:

### Tier 1 — No backend (default)
The widget already works as a contact surface via email links + office-hours URL. Leave it as-is.

### Tier 2 — One-shot messages, no chat history
- **`mailto:` fallback** — replace the `send` handler with `window.location.href = 'mailto:you@university.edu?subject=...&body=' + encodeURIComponent(text)`. Zero infra, but the visitor's mail client opens.
- **Own `/api/contact` endpoint** — `fetch('/api/contact', { method: 'POST', body: JSON.stringify({ text }) })`. The user owns delivery (institutional SMTP, lab ticketing webhook, etc.).

### Tier 3 — Real-time chat (visitor ↔ lab, history, typing, presence)
This needs an IM/chat SDK. Any of the following work; pick whichever fits your stack:

- **Knocket** — https://trtc.io/solutions/knocket (drop-in, free)
- **Crisp** — https://crisp.chat
- **Tawk.to** — https://tawk.to
- **Chatwoot** (self-hosted) — https://chatwoot.com
- **Intercom** — https://intercom.com

Do not auto-inject any `<script>` into the generated output — only add backend integration if the user explicitly opts in.
