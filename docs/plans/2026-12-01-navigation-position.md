# Per-station navigation position

Add top/bottom placement for the complete navigation row, including Ziggy, idle
pause and connection status. Default to bottom for existing configuration. Top
means immediately below the Temporal header. Keep the demo's React slot stable
so moving controls does not reload an iframe or discard an active whiteboard.

The laptop saves a station-specific position plus a monotonically increasing
navigation generation in the existing config payload. A booth stores its local
position with the last controller generation. A later explicit navigation save
supersedes local changes, including a save of the same position. Other config
updates and display generations do not invalidate it. Cache this state for LAN
outages; no new database table or provider credentials are needed.

Expose the choice in the selected station's existing staff settings on both
laptop and Mini. Local and remote saves use their existing authorization paths.
Position previews use the same option. Test auth/validation, SQLite and DynamoDB
persistence, browser reload, independent stations and generation precedence.
Exercise remote and local settings in isolated browser/controller instances,
including iframe identity while the row moves. Merge only; do not deploy, sync
Fieldkit or restart live systems.
