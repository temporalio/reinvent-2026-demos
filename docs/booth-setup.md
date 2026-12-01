# Booth MacBook / Mac Mini setup

Run these on the **demo machine**. Install Chrome, Docker Desktop, Git and Python 3.
Use its assigned station number: **1, 2, 3 or 4**. Examples below use **3**.

## First checkout

```bash
mkdir -p "$HOME/riv"
git clone https://github.com/temporalio/reinvent-2026-demos.git "$HOME/riv/reinvent-2026-demos"
cd "$HOME/riv/reinvent-2026-demos"
```

For an existing checkout, open Terminal in that repo, then:

```bash
git switch main
git pull --ff-only
```

## Set this machine's role

Replace the IP with the address printed on the controller, and use this booth's number:

```bash
cat > .env <<'ENV'
ROLE=booth
CONTROL_IP=192.168.86.108
BOOTH=3
ENV
```

Ask the controller operator to run `./scripts/local.sh pair --station 3` just
before your first startup. Enter the six-digit code (`123-456` or `123456`) within
two minutes. After five attempts, request a new code. Later starts
reuse the saved key. `.env` stays local and contains no work credentials.

## Personal MacBook rehearsal

```bash
./scripts/local.sh --test
```

This prepares containers and opens kiosk Chrome. It installs no login item.
Cmd-Tab to Terminal and press Ctrl-C to stop the test.

## Event Mac Mini

```bash
./scripts/local.sh
```

This prepares containers and installs the supervisor to start Chrome at login.
Keep the station on `http://127.0.0.1:15103/?station=1&managed=1` (change the
station number for each Mini). This is the paired gateway: it receives live size,
position and zoom controls from the laptop while routing demos to the selected
hosted or local runtime. Opening the public `.cloud` URL directly uses the hosted
control hub instead of this laptop, so laptop previews will not reach that page.
Before unplugging the setup keyboard:

- Open Photo Booth once and approve Chrome and macOS camera prompts. If startup
  times out, use **Enable camera** after approving permissions.
- Confirm touchscreen/stylus input.
- With the owner's approval, configure automatic login and power-failure recovery.
- Test an actual reboot. FileVault or management policy may require manual login.

## Load the laptop's iframe preset

Tap Ziggy, unlock the booth's display controls and choose
**Load control iframe default**. It keeps a local copy for use when the laptop is
offline. Local adjustments briefly show a red outline; save them on that browser.

After pulling updates, run `./scripts/local.sh` again. This refreshes the local
launchpad and supervisor as well as the demo containers; saved pairing remains.

## Update or recover without plugging in a keyboard

Normal installation creates **Update & Restart Booth.command** on the Desktop.
Approve macOS Desktop-folder access during setup if prompted. Double-tap the icon
with the stylus to open a new Terminal window. It fetches `main`, fast-forwards the
checkout, runs the booth's `local.sh` startup, and reopens its dedicated Chrome
kiosk. The launcher remembers the actual checkout path, including
`~/riv/reinvent-2026-demos`. Test it before removing the setup keyboard.

It refuses tracked local edits, another branch or local commits absent from
GitHub. It never resets your checkout or deletes Docker data volumes. If a pull,
build or startup fails, it attempts the installed kiosk using cached images,
without another pull/build; the Terminal and laptop panel report failure. This
recovery attempt does not roll back a checkout or partially updated containers.

A Chrome process crash normally recovers automatically within about five seconds.
Supervisor version 8 also detects a closed booth tab or window while Chrome is
still running. After a 30-second startup grace period, two checks five seconds
apart confirm the page is missing, then reopen the station’s managed localhost URL.
This checks only the dedicated booth profile and needs no macOS Automation access.
For a manual browser restart, use the laptop's **Station supervisor → Restart booth
Chrome**. This works over the booth LAN without GitHub.

For a code update from the laptop, open **Mission control → Station 1/2/3/4 →
Station supervisor**, unlock with the laptop-only operator key, then choose
**Update from main & restart** and confirm. Wait for the reported completion
before updating the next station. Update commands require Internet and supervisor
version 5 or newer; they cannot target all four stations at once. The update's Terminal
opens on that station, and progress returns to the laptop.

Existing stations need one manual `git pull --ff-only` and `./scripts/local.sh`
to install this updater. Refresh the controller checkout and run its `local.sh`
too. `--test` creates neither the Desktop icon nor a login item.

## Change a Mini’s station number

Issue a fresh pairing code for the new number on the controller. On the Mini,
fetch its configuration with that number and run `./scripts/local.sh booth --station N`.
Update `BOOTH=N` in its `.env` too, so later plain startup uses the same number.
Select that station in Mission Control. Re-pairing replaces the previous key for
the selected number; each Mini needs its own number.

## Check a connection or container problem

```bash
curl --max-time 5 http://192.168.86.108:15101/control-api/healthz
./scripts/local.sh status
```

If macOS briefly reports `Bootstrap failed: 5`, the installer now waits and retries
the station service. A persistent failure still stops setup and prints the error.

Expected health response: `{"ok":true}`. No new code is needed after normal reboot.
To re-pair, run `./scripts/fetch-booth-config.sh 192.168.86.108 3` with a fresh
code, then run `./scripts/local.sh` again.

[Control-laptop commands](control-setup.md) · [How it works](STATION-SUPERVISOR.md)

## Automatic runtime and changing the laptop address

Supervisor version 9 checks the hosted demo endpoint from each Mini every five
seconds. Two consecutive failures switch to the prepared local runtime; two
successes return it online. The control laptop is not part of this check.
Unplugging it retains cached demo, hidden-demo and display settings. Runtime
switches reopen the booth page; Workflows stay in their original Temporal runtime.

Automatic is the default. An explicit **Force offline** stays offline until an
administrator selects **Automatic** again. On the laptop, choose **Choose
available runtime** to restore automatic behavior.

On a Mini, tap Ziggy, then **Open station connection and runtime settings**. This
local touchscreen page works without the laptop and also lives at
`http://127.0.0.1:15103/station-connection`. Restore Automatic mode, force offline,
or test and save the laptop’s current Wi-Fi address. Address changes retain
pairing and verify the laptop’s signed reply before saving.

A hostname such as `control-laptop.local` can follow IP changes when the venue
permits Bonjour. On the laptop, run `scutil --get LocalHostName` and append
`.local`. The page has an alphabetic and numeric touch keyboard. If Bonjour cannot
reach the laptop, enter its current Wi-Fi IP. Keep port `15101` unless changed.

### Mac desktop wallpaper

A normal booth installation or **Update from main & restart** copies the official
Temporal wordmark over the launchpad space background into
`~/Pictures/Temporal Booth/`. It applies the portrait or landscape 4K image to
each connected display. The images stay on the Mini if the checkout moves.
No Homebrew, sudo, or System Events automation permission is required.

`git pull` downloads the images; running `./scripts/local.sh booth --station N`
(or the desktop update launcher) installs and applies them. The control laptop,
`--test`, and `--dry-run` do not change desktop settings.

To apply the saved wallpaper again, run
`python3 scripts/setup/install_booth_wallpaper.py` from the checkout. A wallpaper
error prints a warning and leaves the kiosk running. A headless update saves the
files; run the helper after connecting the display.

### Staff whiteboard

Tap the Temporal wordmark immediately above **Crash Course** on the screensaver to open Excalidraw. The wordmark keeps its existing image, size and placement. The whiteboard is outside the mission catalog and planet list.

The canvas fills the entire saved demo rectangle, without the lower business or workflow panels. Use **Screensaver**, **Crew**, or a mission button in the footer to leave. The automatic return timer stays paused while the whiteboard is open.

Sketches save in that browser on that Mini and reopen on the next visit. The pen tool starts selected and stays selected between strokes. Finger drawing also works. Use the editor menu to clear the canvas. File import, save, export and image insertion controls are disabled. The editor and fonts ship with the launcher and do not require an internet connection or another service. Pull main and run the normal booth update to install them.

### Temporal workflow links

Demo workflow links select the launcher's bottom **Temporal UI** panel. The launcher guards links created after a run starts, removes new-tab targets and normalizes Cloud, internal-host and local execution URLs onto its configured Temporal proxy. Workflow and run IDs remain intact. Namespace-level links open the configured workflow list.

This covers Tacos, Money Transfer, Data Pipeline, Loan, No Roads, Travel Agent, Agentic SDLC, AgentCore, Photo Booth and Flight Simulator. Flight and Photo reveal the lower panel while preserving the live demo; **Return to full demo** restores their full-area view. Tacos does not offer a second Temporal embed inside its upper panel when embedded in the launcher.

The panel follows each station's newest run by itself. It picks the link that just appeared, so finished runs and links to other runs or child agents do not pull it away. Mark those secondary links `data-booth-inspect`; they open only when tapped. New-tab links inside Temporal UI to its own pages also stay in the panel.

Install the updated launcher with the normal **Update & Restart Booth** action on every Mini. These protections are applied by the launcher even while a hosted demo still serves older link markup.

### Mouse pointer and text selection

Station URLs (`?station=N`, with or without `managed=1`) hide the mouse pointer and turn off text selection everywhere: launchpad panels, Ziggy settings, screensaver, whiteboard, every demo iframe and Temporal UI. Text fields still accept typing and selection.

To change it on one browser, tap Ziggy and choose **Show** or **Hide** under **Mouse pointer**. No PIN is needed and the choice survives a restart. Other browsers, including the control laptop's `/config`, keep the pointer. The system draws menus such as an open drop-down list, so macOS may show its own pointer over them.

### SDLC GitHub walkthrough

For Agentic SDLC, **See it on GitHub** replaces **Workflow code** in the bottom panel. It plays a captured, silent walkthrough of the prepared sandbox repository and example PR #3: repository files, the agent review, code changes and regression tests. The panel explicitly labels the recording; it does not represent the current booth run.

Use the large **Play/Pause**, **Restart**, and chapter buttons with a finger or stylus. Video and poster files are bundled with the launcher, so playback needs neither GitHub access nor another browser window. Other demos retain **Workflow code**.


### Installed revisions in Mission Control

Unlock **Station supervisor** on the control laptop's `/config` page to see the
latest public `main` commit and each station's installed commit. GitHub checks run
in the background at most once a minute. A failed check retains the previous hash
and labels it unconfirmed. Disconnected stations show their last reported hash.

Each installed supervisor carries its source commit in the binary. Fetching a new
commit alone does not change that report, including when a container build fails.
Older supervisors report no installed revision until their next successful
**Update from main & restart**. Update the control laptop as well to see these fields.
A different hash means an update is available; it does not assert Git ancestry.


### Daily usage and source QR codes

Usage receipts already include their original UTC open timestamp and the laptop's
receipt timestamp. After updating the controller, Mission Control adds a day
selector and **Daily totals CSV** / **Timestamped opens CSV** downloads. Daily totals
use Las Vegas dates (`America/Los_Angeles`), including for older receipts and delayed
offline sync. The laptop saves `~/riv/demo-usage/demo-usage-daily.csv` alongside
its existing all-time CSV, per-open CSV and permanent database. Counts remain demo
opens, including repeat visits, rather than completed runs or unique visitors.

Business impact panels have three short outcomes and a QR labeled
“get the demo on github.” QR assets are bundled locally; scanning opens the source
on the visitor's phone. Original repository mappings live in
`apps/launchpad/src/demoSources.json`. Flight Simulator and Photo Booth link to their
current implementation in this monorepo. Cornelia's video has no Business impact tab.

**Whiteboard** is in the footer between **AI / AWS missions** and **Screensaver**.
The screensaver logo no longer opens it. The board starts dark and saves after
strokes rather than during them; drawing stays local to the browser on that Mini.
This does not change UPDD or the TV driver. Verify physical stylus latency after a
later staff-controlled rollout.

### Money Transfer amounts

The form shows **Insufficient funds** and blocks review when an amount exceeds the
selected source account's displayed balance. The API also rejects excessive,
nonpositive or nonfinite amounts before starting a Workflow. These checks use the
demo's configured account balances. The intentional invalid-destination scenario
still reaches its Workflow. A rejected API request stays on the review screen with
an error message.


### Put station buttons at the top

Unlock Ziggy settings on a booth, choose **Button row position → Top of screen**,
and save on that browser. The choice survives refreshes and hub outages. The
button row moves below the Temporal header, above the demo area; the bottom
position remains the default.

From the control laptop's `/config`, select one station, choose **Top of screen**
or **Bottom of screen**, then **Save settings**. That save supersedes the station's
local choice, even if you re-save the controller's existing position. Other station
settings do not clear a local choice. The setting applies on the next poll without
reloading the running demo or changing its saved zoom and geometry. Existing
screensaver behavior is unchanged. Update the laptop and stations before using
this new option. Deployment and running-system restarts remain staff-controlled.


### SDLC GitHub links stay in the booth

In the embedded SDLC demo, GitHub links select the existing **See it on GitHub**
recorded walkthrough in the lower panel. This includes issue, PR, approval,
Markdown, nested storefront and JavaScript popup links. The upper run stays open.
GitHub still blocks direct page embedding, so the lower view remains explicitly
labeled as a recording rather than the current run. SDLC's iframe also blocks new
browser windows and top-level navigation. This launcher-side fix works with the
existing hosted SDLC frontend after the launcher is updated. Standalone SDLC
outside the booth is unchanged. Merge only; deployment stays staff-controlled.
