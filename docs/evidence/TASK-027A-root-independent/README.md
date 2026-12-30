# TASK-027A R2 independent real browser verification
2026-12-30, actual Cocos Web Mobile build / 127.0.0.1:18028/town-shop-027a-r2/. Chromium isolated new context; no existing player save read or write.
- Real new game projected player coordinates; keyboard W/S/D/A, diagonal W+D and S+A, reverse motion. 7 checks.
- Actual shop layout editor, valid projected lamp placement, occupied counter rejection, no JS or network errors. 4 checks.
- All 11/11 passed (results.json). During first attempt an 08:05 employee-leave story appeared and paused the game. This was not movement failure; the corrected test makes a real choice before repeating the movement.
- A still uses historical fine 16px geometry (B core and new profile are separately implemented). The screenshots are actual Cocos game, not the standalone 026A HTML.
- To re-run on Mac: ISO_URL=http://127.0.0.1:18028/town-shop-027a-r2/ node verify-027a.cjs (Node 24 and local playwright-core); outputs /tmp/town027-root-accept, no video tracked.
