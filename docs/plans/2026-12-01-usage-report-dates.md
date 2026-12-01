# Dated demo usage reports

The screenshots show matching counts under different demo names and row orders.
Keep receipt storage unchanged. Add All counts and Today's demos controls, with
historical dates available in the daily view. Use Las Vegas calendar dates from
the original open, including delayed station receipts and daylight saving time.

Generate the primary dated CSV from the same loaded snapshot as the table. Each
row has date, timezone, demo ID, display name, total and four booth counts. Include
zero-count demos on recorded dates, and omit subtotal rows so spreadsheet sums
count each open once. All dates sum to the All counts view; a selected date sums
to that day's view. Also offer an all-time summary with its date range and a
clearly labelled latest-data download of individual timestamped receipts.

Keep the existing SQLite database and permanent laptop CSV exports. No reset,
Fieldkit sync, deployment, control process refresh or booth restart is included.
