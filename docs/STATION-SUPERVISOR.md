# Station design and recovery

For commands, use [control setup](control-setup.md) or [booth setup](booth-setup.md).
This document explains the design.

## Processes and ports

The control laptop runs a small Docker stack: gateway, static admin frontend and
control hub. No demo workers, Docker socket, home directory or host file share is
published to the booths. The controller has these separate listeners:

| Listener | Purpose |
| --- | --- |
| Laptop LAN IP, port 15101 | One-time pairing downloads, read-only settings and signed station polls |
| Laptop localhost, port 15102 | Private admin UI, login and operator commands |
| Booth localhost, port 15103 | Native supervisor's browser gateway |
| Booth localhost, port 15101 | Prepared local demo stack |

The LAN listener rejects admin/login routes, operator commands, demo APIs and
arbitrary files. It strips cookies from device requests, limits request rates and
body sizes, and has short timeouts. Controller containers have CPU/memory bounds.
The same separation applies to legacy LAN-enabled startup. Localhost-only developer
`up` still serves the normal demo UI on port 15101.

The booth supervisor runs directly on macOS, outside Docker. Chrome keeps one
loopback origin. The supervisor always serves the launchpad, navigation, settings UI and packaged
media from the local stack. Photo Booth HTML/assets are also local so camera
startup and permission guidance match the checkout. Photo Booth API/media and
other demo traffic follow the hosted/local selection;
runtime capabilities come from the selected backend, and control traffic goes to
the laptop. This keeps booth controls current even if a hosted UI deployment lags. Browser station identity, camera permission
and cached settings therefore remain on one origin when the backend changes.

## Network pairing

`pair --station N` on the trusted controller generates a six-digit code, shown
as `123-456`. The booth accepts either format. It expires after two minutes and
permits five exchange attempts for that station, including malformed attempts.
The counter is committed before checking the request and survives hub restarts.
A fresh code from the trusted controller resets the limit; booths cannot reset it.
Successful pairing consumes the code. Interrupted exchanges count as attempts.

The client and controller use [SPAKE2](https://github.com/warner/python-spake2), a
password-authenticated key exchange, with separate client/server confirmations.
The short code is never sent or used alone to derive the permanent key. Fresh
exchange randomness creates a 256-bit station key automatically; neither that key
nor the code crosses the LAN. Nonces, station identity and exchange sessions bind
the confirmations. Re-pairing revokes the station's old key. A replaced or expired
code invalidates pending exchanges. Existing paired machines keep their keys.

Update the checkout on both machines and restart the controller before using short
codes. Outstanding codes from the previous protocol must be regenerated. The
fetch wrapper installs its pinned exchange dependency in the ignored tooling venv.

The fetched config is mode 0600 under `tmp/booth-config/`. Installation copies its
settings into the user's supervisor support directory. The laptop operator key
stays on the laptop, is independent of work accounts, and is never given to a booth.
Machine commands require that stronger key; the date PIN alone cannot issue them.
Public settings contain geometry/demo flags, not provider credentials. A connected
booth's shared settings view is read-only. Device-only fallback edits remain
available when the laptop cannot be reached.

This is an application endpoint, not SMB/NFS, Remote Login or remote desktop. The
setup does not enable those services. The LAN still exposes this limited HTTP
service; Docker is not a guarantee against every host compromise. Use the private
booth LAN, keep the OS/runtime patched, and follow the device owner's policy.

## Startup roles

The repo-root `.env` supplies `ROLE=control` or `ROLE=booth`. Booths also set
`CONTROL_IP` and `BOOTH=1` through `4`. `./scripts/local.sh` selects that role;
`./scripts/local.sh --test` runs a booth rehearsal. A first booth start prompts for
a pairing code before preparing containers. Subsequent starts reuse its saved JSON.
Explicit subcommands and `--station` still work and override the defaults.
The loader reads only these three plain values and never executes shell text;
exported environment values override `.env`. With no role, legacy `up` remains the default.


`control` starts the laptop side and prints both admin and station addresses.
`pair` issues a code; it does not start services. `booth --station N` prepares the
local containers, then launches/installs the native supervisor. It uses the config
fetched for that number. The explicit number must match the pairing file.

`--test` runs a separate Chrome profile under `tmp/station-test` in the foreground
and creates no login item. Ctrl-C stops it and its Chrome. Event installation uses
`io.temporal.reinvent-station`, a per-user LaunchAgent, and
`~/Library/Application Support/TemporalReinventStation`. Chrome uses `--kiosk` to
hide browser chrome. Older file-based `--pairing-file` setup remains available for
compatibility, but current setup requires no file transfer.

The installer does not change FileVault, automatic login, power settings, camera
permissions or device-management policy. An account that requires a password after
boot cannot be made into an unattended GUI kiosk by this script. Test the owner's
actual Mac Mini before removing the setup keyboard.

## Connectivity and recovery

The supervisor polls the laptop every three seconds independently of Chrome.
The browser reads settings every half second through its loopback gateway. It
retains cached settings and its selected runtime while the laptop is absent;
reconnection requires no operator action. Commands expire after two minutes and
acknowledged command IDs are saved before acting.

At startup, a saved local preference stays local. Otherwise an HTTPS runtime check
against the configured hosted site chooses hosted or local. It does not ping
Google. Losing internet during a demo updates the indicator rather than silently
replacing the attendee's screen. Staff can switch from the laptop.

The local launcher is prepared in either mode. In online mode, health recovery
checks its gateway, frontend, local hub and Photo Booth frontend; offline mode checks demo services too.
Docker restart policies recover exited services. Local health recovery runs every
45 seconds, excludes intentionally completed setup jobs, and has retry bounds.
The supervisor restarts only its own Chrome process group, including on a laptop
restart command. It cannot recover a frozen OS or bypass the macOS login screen.
A mode change starts a fresh browser screen. Workflows remain in their original
Cloud/OSS runtime; they do not migrate between them.

Recovery uses cached images with `--no-build --pull never`, preserving named data
volumes. The first installation needs internet to obtain/build dependencies. All
media, including Cornelia's unchanged MP4, is tracked in the repository. Offline
mode supports the local adapters and mocks; it cannot provide real model generation
or email delivery without internet.

## Maintenance and physical security

Stop event auto-launch from a staff Terminal:

```bash
launchctl bootout "gui/$(id -u)/io.temporal.reinvent-station"
```

The supervisor log is in its support directory. Controller/container logs are
available with `./scripts/local.sh logs`. Keep the controller data volume to retain
settings and pairing credentials. Generate event pairing codes on the event LAN;
the download metadata includes the laptop's current address.

Kiosk is presentation, not protection against a hostile USB keyboard. Use a locked
enclosure, protect unused ports and accessible hubs, and secure approved camera and
touchscreen cables. Keep one staff keyboard/trackpad for OS-level failures. Do not
assume Mac laptop USB accessory approval applies to a Mac Mini.

## Validation limits

The original isolated MacBook rehearsal covered native Chrome restart, actual
hosted/local routing, cached settings during hub loss, reconnect, saved mode and
unavailable-hosted startup. Fullscreen visual behavior, camera permissions, physical
Mini reboot/power recovery and multi-day stability remain hardware acceptance work.
Network-pairing and listener isolation have separate tests; a successful build does
not establish those physical checks.

## Explicit updates from main

The desktop launcher and the signed per-station `update` command use one installed
helper. The command accepts no shell text, paths, URLs or branch names. It opens a
fixed `.command` in Terminal outside the supervisor's LaunchAgent, so rebuilding
and reloading that supervisor does not kill its own updater. Supervisor version 5 and newer
report update state, revision and completion separately from command receipt.

The controller permits one update at a time, requires a connected compatible
supervisor, and rejects updates targeting all stations. The helper locks out
duplicate Desktop launches too. It fetches only the expected public repository's
`main`, requires a clean tracked checkout and a fast-forward, then runs the same
station startup and installer. Pairing, saved mode, browser profile and named
Docker volumes are retained. Health repairs pause while the updater holds its
lock; browser crash recovery continues.

Failure attempts a cached installed-supervisor restart without network or builds;
it is reported as failure, not a successful update. It does not roll back Git or
partially updated containers. A lost updater lock is reported as an interrupted
update so another attempt can be made. macOS Terminal/Desktop permission prompts,
actual Mini updates and physical stylus use still need station acceptance testing.

## Demo visibility

The controller's Hidden toggle is independent of On/Off. It removes a mission
from every matching mission list and its screensaver planet, including timed
planet previews. It does not stop a running demo or change whether it is enabled.
Tap Hidden again to show it with its previous availability. Per-station visibility
can override the global value; Inherit restores both global visibility and global
availability. Saved visibility stays available from the station's cached settings
if the laptop disconnects. Update both controller and Mini launchers to use this
setting; older launchers do not filter hidden missions.

### Change the control laptop address by touch

After installing supervisor v6, open the booth's staff settings and tap **Set or reset control laptop address**. Enter the laptop's current Wi-Fi IPv4 address with the keypad; the normal port is **15101**. Tap **Test & save**. The station verifies the paired laptop's signed reply before saving; a failed check leaves the previous address intact. The override survives restarts and station updates. **Restore original address** tests and restores the address from the original pairing file. Changing networks does not require copying the pairing key again.

Install this update on each Mini before relying on this screen. It is served by the local supervisor even if the controller is unreachable. A replaced controller with new pairing keys still requires pairing again.

Hosted Flight Simulator games share the `ri26-flightsim` leaderboard, grouped by Las Vegas day. Local fallback runtimes have queue-specific boards and do not merge scores into the hosted board.

Manual flight repairs earn up to 1,000 points, falling linearly to zero over three seconds from the failure. The final required tap awards the remaining bonus once. The yellow bottom-border bar shows time left; there is no live points counter. Temporal's automatic repairs earn no repair bonus. Failure times missing after a restored session earn no bonus.

### Flight pilot names and moderation

Flight Simulator asks for a public pilot name of up to 25 characters, including spaces and punctuation. New flights do not collect email or save email leads. The existing basic name filter still substitutes a neutral callsign for blocked names.

On the control laptop, unlock staff settings and use **Flight leaderboard → Load / refresh leaderboard**. **Hide entry** removes that flight from all paired booth leaderboard displays, including previous-day podiums; **Show entry** restores it. Settings persist on the controller and booths cache the last received moderation list. Connected leaderboard screens check for changes every three seconds. This hides public display entries without deleting scores or Workflow records. The shared-board loader requires internet; separate offline fallback boards are outside this control. Update the laptop controller and each Mini before using it.

If a flight cannot submit its score, the result screen says **Score saved on this browser only**. **Staff connection status** distinguishes a failed session start from a failed score submission and shows an HTTP status when available. Unsubmitted browser scores remain visible in a separate **Saved on this browser** section after the shared leaderboard reconnects. They are not represented as shared rankings or automatically uploaded. Browser storage is specific to its origin and browser profile.

A disconnected control laptop does not prevent an online flight from using the hosted API or Temporal. Controller traffic and hosted flight start, telemetry, finish and leaderboard traffic use separate routes.

If the Temporal flight session cannot start, visitors can retry or explicitly choose **Play on this browser only**. Browser-only play remains available without the control laptop or flight service, and clearly states that it does not use Temporal or submit a shared score.

## Local Photo Booth review copies

Supervisor v7 keeps both the captured portrait and finished JPEG strip on each
Mini, independently of the control laptop:

```
~/riv/photos/YYYY-MM-DD/<capture-id>/original.jpg
~/riv/photos/YYYY-MM-DD/<capture-id>/strip.jpg
```

The date uses the Mini's local calendar. The original is the cropped, mirrored
portrait submitted to generation, rather than the camera's uncropped sensor image.
Retakes get separate folders; a capture abandoned before generation keeps only
its original. New folders and files are private to the macOS account. Photo folders
are ignored by Git when the checkout itself is `~/riv`.

The attendee sees a local-retention notice before capture. The supervisor saves the
original immediately and records the session without an email address. It polls
the backend that accepted that session for the finished strip, even after the
attendee leaves the screen or Chrome/supervisor restarts. A temporary network or
write failure is retried; failed local copies do not block generation or email.
The gateway does not expose saved images through HTTP. Review them in Finder.

Files remain until staff deletes them. Check available disk space during the event.
Delete a completed capture's folder to remove both copies and its session metadata;
deleting a pending folder also stops its strip retrieval. No automatic cleanup runs.
The archive contains no individual generated frames or animated GIF.

Use **Update & Restart Booth** on each Mini once to install v7 and rebuild its local
Photo Booth frontend. An updated hosted page by itself cannot write files to a Mac;
the native supervisor and its `http://127.0.0.1:15103` gateway must be running.
The installer sets `photo_archive` to `~/riv/photos`, and v7 uses that same default
for an existing configuration without the field. Reboot/camera/physical disk checks
must still be performed on each event Mini.

## Drag scrolling in the embedded Temporal UI

The booth injects drag-to-scroll input support into its same-origin Temporal UI
frames. This covers touchscreens and pens that macOS exposes as mouse input:
dragging scrolls the nearest pane instead of selecting text. At a pane boundary,
the remaining motion passes to its scrolling parent inside the iframe. Horizontal
payload panes can scroll too. A drag does not activate the link under its endpoint.

Taps, editable fields, native touch scrolling, wheel input and modified mouse
selections retain their normal behavior. The handler stays installed through
Temporal UI's internal navigation. It changes input behavior without restyling the
Temporal UI. Run **Update & Restart Booth** on each station to refresh its local
launcher and gesture script; updating the hosted build alone does not refresh a
managed station's locally served launcher.

## Collect photos on the laptop

Update the controller and each Mini to supervisor v13. Open the laptop's
`http://localhost:15102/config`, unlock **Station supervisor** with your existing
operator key, and click **Collect Photo Booth photos from all booths**. Selecting
one station offers the same button for that booth only.

The copies appear in Finder under:

```
~/riv/photos/booth-1/YYYY-MM-DD/<capture-id>/original.jpg
~/riv/photos/booth-1/YYYY-MM-DD/<capture-id>/strip.jpg
```

Booth numbers and dates come from the station and its original capture date.
The console reports copied files and files already saved. Disconnected stations
remain queued; interrupted transfers resume automatically. A new collection skips
matching files and includes strips that finished since the last collection.
The originals stay on the Minis. No files are automatically deleted.

The controller's native Docker setup mounts this host folder explicitly so the
copies survive container replacement and remain available after the event. These
are staff review copies; they are not served through an HTTP download route.

Refreshing the laptop control page does not stop collection. Jobs live in the
controller database, and paired supervisors upload independently while the
controller stack is running. Refreshing only locks the browser controls again.

Photo uploads have separate per-booth rate limits. Docker Desktop may present all
LAN stations as one source IP, so uploads must not share the heartbeat limiter.
The regression check is `python scripts/local/test_upload_rate_limits.py`.
