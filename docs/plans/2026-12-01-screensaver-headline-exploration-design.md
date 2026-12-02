# Screensaver headlines

The seven-variant design was approved for merging after local preview.

Rotate the headline once each time the screensaver document opens. Store only the
next index in sessionStorage, so a tab follows a predictable sequence. Keep each
headline still during the visit. The existing announcement rotation is separate.
If storage is unavailable, use Crash Course. Do not launch a matching demo or change
the selected planet when changing the headline.

Include seven choices: Crash Course, code, data pipelines, payments, agents,
agent harness and a hiring message. Crash Course uses a single line. Exclude Photo Booth and Flight
Simulator topics. Fit each phrase inside the existing heading width,
and let the heading take only the height its lines need. Keep the original
spacing between the Temporal logo, headline and NO LOST STATE tagline; do not
reserve extra space for the one-line Crash Course variant.

Open /screensaver/headline-exploration.html for the optional comparison
page with message buttons and a next-visit button. An optional ?headline=payments
on the launcher previews a specific variant without advancing the visit sequence.

The preview checks fit, return behavior and the unchanged demo-launch interaction.

Use the same font size on both lines of each phrase. Fit the longer line to the
heading width and apply that size to both lines; center shorter lines. Keep every
line unwrapped. Balance longer copy as WHAT IF YOUR DATA / PIPELINES NEVER
FAILED and WHAT IF YOUR AGENT / HARNESS NEVER FAILED. Keep the other
headlines plural.

The screensaver iframe covers the whole logo frame. Its interactive stage fits
below the announcement, while decorative asteroids can travel behind the banner
and its transparent margins up to the outer logo rows. The stage remeasures when
the announcement or viewport changes size.
