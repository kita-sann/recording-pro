# Project State

## 2026-04-24 - LP Marketing Review Notes

Summary:
- Reviewed `index.html` as a landing page for Recording Pro from a marketing and conversion perspective.
- Main conclusion: the visual polish is good, but the LP needs stronger trust signals, tighter positioning, and consistency across pricing/submission copy before pushing harder on traffic.
- These notes are intended to hand off to Claude Code for implementation planning.

Priority Issues:
- Remove or replace unverified social proof in `index.html`.
  - The social proof section includes placeholder comments plus live-facing stats: `150+`導入企業数, `5,000+`録画回数, `98%`継続利用率.
  - It also includes testimonial-style names and quotes that appear fabricated or unverified.
  - Recommended action: remove this section until real data exists, or replace with verifiable trust points such as Chrome Web Store availability, no card required, 25-minute free recording, browser-local processing, and Google Drive `drive.file` permission.
- Fix pricing and plan consistency across channels.
  - `index.html` uses `Free / Light / Basic / Heavy`.
  - `store-listing.md` still says `Free / Pro` and `Pro ¥980/月`.
  - Recommended action: align plan names, prices, recording limits, AI limits, and CTA language across LP, Chrome Web Store text, privacy policy, and any extension UI copy.
- Re-check competitor comparison before publishing.
  - `index.html` compares Loom, tl;dv, and Notta, but prices/features are volatile.
  - Official pages checked on 2026-04-24:
    - Loom pricing: https://www.loom.com/pricing
    - Notta pricing: https://www.notta.ai/pricing
    - tl;dv: https://tldv.io/
  - Recommended action: either cite comparison date/source clearly and update values, or soften the comparison to focus on Recording Pro's positioning rather than exact competitor claims.
- Resolve privacy/AI handling inconsistency.
  - LP FAQ says Light+ users do not need their own API key because AI is provided via server.
  - `privacy-policy.html` says users provide API keys for OpenAI/Anthropic and keys are stored locally.
  - Recommended action: decide the actual product behavior, then align privacy policy, FAQ, settings UI, and store listing.

Recommended Positioning:
- Current hero: `1on1・面談の記録と振り返りを、AIが自動化`
- Stronger conversion-oriented direction:

```text
1on1後の議事録作成を、録画だけで30秒に

Chrome拡張で面談を録画すると、議事録・改善提案・振り返りメモをAIが自動生成。
Google Driveへの保存までまとめて完了します。
```

CTA Suggestions:
- Current CTA: `無料で1on1の議事録化を試す`
- Recommended primary CTA: `Chrome拡張を無料で追加`
- Recommended secondary CTA: `導入効果を見る` or `料金を見る`

Recommended First-View Trust Points:
- `カード登録不要`
- `25分まで無料`
- `録画データはブラウザ内で処理`
- `Google Driveは drive.file 権限のみ`
- `次回の1on1からすぐ使える`

Recommended Section Order:
- Hero
- Before / After
- Product screenshots
- 3-step usage flow
- Security / data handling
- Features
- Pricing
- FAQ
- Final CTA

Copy/Content Notes:
- Make the quantified value more concrete: emphasize meeting-note work saved after each 1on1.
- Keep the message focused on managers, HR, CS, and interview/review workflows rather than generic screen recording.
- Add an early trust/security block because Chrome extensions with recording, AI, and Drive permissions create adoption anxiety.
- Keep screenshots prominent; the product UI is a useful credibility signal.
- If actual social proof is not available, avoid fake metrics. Use transparent product facts instead.

Files Reviewed:
- `index.html`
- `store-listing.md`
- `privacy-policy.html`
- `manifest.json`

No git commit was made for this save.
