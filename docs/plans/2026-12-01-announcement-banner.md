# Announcement banner draft

Do not merge yet. Event copy is supplied; visual approval is pending. Edit
`apps/launchpad/src/announcement.json` (`messages`, each with `line1` and optional `line2`, plus `enabled`)
before approving the PR if event details change.

Visual order on demo and Whiteboard screens:

1. Upper scrolling customer logos.
2. Rotating announcement: white fill, purple-to-blue gradient border, black text.
3. Button row if that station uses top navigation.
4. Temporal mark and demo name.
5. Existing adjustable demo area.
6. Button row if that station uses bottom navigation.
7. Lower scrolling customer logos.

Both lines use the same font family. The date/time is 20% smaller than the
description. The supplied descriptions fit on one line at the booth width. Multiple messages rotate every 30 seconds: the whole bar
slides out while the next slides in over 450ms. The tallest message reserves space
so the iframe never shifts during rotation. Reduced motion uses an instant swap;
a single message stays still. There are no external requests or markup renderer.
Disabled or empty copy removes the banner and its reserved space.

Include the screensaver in this draft so idle booths also display the message.
The parent owns the banner and logo rows; the existing screensaver fits into the
space below, with its duplicate logo rows hidden. Without a banner, its original
full-screen layout and logos return. The staff layout preview uses the same parts.

The banner is in the flex layout, above the presentation bounds. Each station's
saved width, height, offsets and zoom continue to apply inside those smaller
bounds. Do not manually shrink any station: all four currently have 85% height,
which stays 85%. Required manual adjustment is 0 percentage points for every booth.

Measured with placeholder copy, in an isolated browser using copies of current
booth settings (no live writes):

| Viewport | Banner plus spacing | Demo-area height before / after | Saved height |
| --- | --- | --- | --- |
| 1080 x 1920 | about 105px | 1440px / 1351px | 85% unchanged |
| 2160 x 3840 | about 192px | 2907px / 2744px | 85% unchanged |
| 1920 x 1080 | about 172px | 598px / 451px | 85% unchanged |

The two portrait cases lose about 4.2 to 4.7 percentage points of full-screen
height from the demo rectangle automatically. Landscape uses more of the screen
for two lines. Recheck wrapping with final copy before merging. Top and bottom
navigation were checked; the app iframe remained the same DOM instance while its
available space changed. Screensaver shows one banner and two visible logo rows.

Whiteboard's existing `.launchpad-whiteboard .logo-track` rule pauses logo
animation for the whole view to reduce drawing-time rendering work. Its saver
also waits until all pointers release and there is a one-second quiet gap.
This PR leaves those performance choices unchanged.

No merge, Fieldkit sync, deployment, station restart or live config change.

Reserve 50px of extra space above and below the banner. Message rotation pauses
while Whiteboard is active and resumes its sequence after leaving. This adds
100px to the measurements above; station height settings still need no change.

The screensaver uses the shared demo backdrop behind its banner and transparent
inner page, so the space-and-glow artwork continues behind the top area. Its
heading reads WHAT IF YOUR / CODE NEVER FAILED at 124px / 86px on the 1080px artboard,
with three words spaced across each line.

The draft now includes the three Dec 2/3 event announcements. Date/time is 80%
of the message size. Each description stays on one line; its font follows the
banner width so the longest supplied message fits the booth screen. Still held
for approval; do not merge automatically.
