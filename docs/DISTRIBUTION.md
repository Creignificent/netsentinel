# NetSentinel Distribution: the PatchPost Bridge

*Internal doc. Sponsored by CREIGNIFICENT LLC.*

## What PatchPost is
PatchPost is Creignificent's cybersecurity content-ideas agent. Each cycle it pulls new vulnerabilities, filters and ranks them, logs them to a Google Sheet, and emails a brief with draft posts to Terrence at Creignificent@gmail.com. Terrence approves every draft before anything is posted.

## The bridge
Every PatchPost draft gets one extra line at the bottom before Terrence reviews it:

> Check what's actually on your network. Scan this.

That line is followed by the NetSentinel QR code, which points to **https://netsentinel-five.vercel.app/landing.html**.

- The QR line is an addition only. PatchPost's core workflow (vulnerability pull, filtering, ranking, Sheet logging, the email brief) stays the same.
- Terrence approves the line per draft, the same as the rest of the post. Nothing is published automatically.

## Which QR goes where

| Platform | What gets added | QR file |
|---|---|---|
| X post | The line in the post text, plus the QR image attached | Teal on dark: `assets/qr/netsentinel-live-overlay-1080.png` |
| TikTok caption (if drafted) | The line in the caption. A caption can't hold an image, so put the QR on the video or cover, or include the URL. | Teal on dark, on the video or cover frame |
| Image posts (graphics, carousels, flyers) | The QR embedded in the image | Black on white: `assets/qr/netsentinel-live-sticker-2400.png` (or `.svg` for print) |

Shared box copies are in `/workspace/netsentinel-qr/live/`. The current codes encode the root URL https://netsentinel-five.vercel.app, which redirects to `/landing.html`.

## Measurement rule
1. Run **one** QR post this week.
2. Compare its click-through rate (link clicks or scans divided by impressions) against the other PatchPost posts from the same period. Use X analytics, plus Vercel visits to `/landing.html` if available.
3. Report back to Terrence with the numbers and a plain verdict on whether the QR post outperformed. He decides whether to keep the line.
