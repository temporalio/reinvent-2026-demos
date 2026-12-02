# Collect booth photos on the control laptop

The laptop-only machine controls offer collection for all booths or the selected
booth. The existing operator key authorizes collection. Each paired station sends
only original.jpg and strip.jpg from its validated local date/capture folders,
using signed, replay-protected requests over its outbound LAN hub connection.
No new station listener, image-serving route or browser download is required.

The laptop writes ~/riv/photos/booth-N/YYYY-MM-DD/capture-id/ files through a
host-mounted folder, alongside the existing persistent demo-count folder. Every
file has a size bound and SHA-256 check. Partial files resume after interruption;
completed matching files are skipped. Existing different files are never replaced.
The station retains its originals and strips. Session metadata is not copied.

Collection jobs and file progress persist in SQLite. A disconnected station keeps
its queued job until it reconnects. An interrupted transfer retries without
restarting the demo. The console shows per-booth copied/skipped counts and state.
Another collection picks up strips that finished after an earlier collection.

Both controller and native supervisor require this update. Older supervisors keep
running demos and display an update-needed message for pending photo collection.
The photo directory has host-group access so staff can review files in Finder.

Validation uses synthetic JPEGs, isolated Docker services, authenticated requests,
interruption/restart checks, duplicate collection, and rejected cross-station,
invalid-path, symlink and checksum cases. No attendee photos or live settings are
used for tests. The announcement banner remains in its separate held draft PR.

Verification: 88 controller tests passed in Docker, including persisted resume,
duplicate copies, later strips, cross-station rejection and invalid destination
checks. The real Go sender also copied originals and strips through the Python
HTTP API to an isolated host mount, including photos requiring multiple chunks.
The browser collection button queued all four stations. Whiteboard reopened in
dark mode with Draw and Thin selected after seeding saved rectangle/bold settings.
