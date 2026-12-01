# Post-opening booth improvements

Build and merge only. Do not sync the Fieldkit branch, deploy, refresh the control
laptop, or restart stations. Staff will choose a later rollout window.

Business impact uses one headline, one short summary and three outcomes, retaining
simulation and preview notes. A bundled black-on-white QR sits at the panel's
bottom right. Original public repository links were checked against fork metadata;
Loan uses temporal-community, and the two custom Holodeck apps use this monorepo.
No QR depends on a remote image service or opens a kiosk tab. Regenerate with
`uv run scripts/generate-demo-source-qrs.py`.

Whiteboard gets a visible footer button between AI / AWS missions and Screensaver.
The screensaver wordmark becomes decorative again. Opening always starts dark;
the theme menu remains available. Scene serialization waits until all pointers
release and input has been quiet for one second. Closing flushes pending work.
Decorative logo animation pauses while drawing. These changes remove application
work from live strokes; physical TV/UPDD latency still needs a booth check.

Usage already stores original open and receipt timestamps. Keep those receipts
and all-time exports unchanged. Aggregate historical and new opens by the open's
calendar day in America/Los_Angeles, including daylight saving changes. Add a day
selector and daily/individual CSV downloads behind the existing laptop staff
session. Save demo-usage-daily.csv beside the existing laptop exports. A resumed
station receipt belongs to the day it was opened, regardless of when it syncs.
