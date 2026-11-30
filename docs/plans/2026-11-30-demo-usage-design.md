# Persistent booth usage counts

Count each admitted demo open, including video and repeat visits. Do not imply
completed runs or unique visitors. Record no attendee information.

The managed launcher queues a receipt in browser storage. The native supervisor
saves it on disk, then sends it through the existing signed station poll. A
confirmed receipt is removed from the pending queue; retries reuse its ID.
The control laptop stores receipts in SQLite with a station/receipt unique key.

Mission control shows all-time totals and four station columns. A dedicated host
folder, `~/riv/demo-usage/`, contains the database plus automatic totals and raw
receipt CSV files. They remain usable after the event without containers or LAN
access. The folder grants access to the owner and the container's supplementary
group, and contains no credentials. Report reads require authenticated local
staff; the LAN listener gains no reporting or unsigned write endpoint.

Verify offline queuing, restart persistence, duplicate acknowledgements, signed
station attribution, CSV export recovery, browser queue retries, and real UI
rendering. Physical Mini installation remains a separate rollout step.
