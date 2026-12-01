# Travel list and Harness Console correction

The hosted app still serves the pre-fix trip styles. Reproduced all 50 buttons
shrinking to 44px, with route text extending below their borders, inside the full
launcher iframe and shared theme. The native build from main did not reproduce it.

Use block flow for the scrollable list and buttons: name, then route, with height
determined by text and padding. Long routes wrap. Keep state in the button title
rather than adding a third visible line. Add equivalent scoped rules to the booth
stylesheet so updated stations also correct the older hosted frontend.

Restore Harness Console in the custom app. The shared embed bridge adds the same
control to older hosted builds if missing. Navigation stays in the upper frame and
retains booth/station/session context; the console's Trip view button returns there.
Remove the obsolete production-console explanation. This reverses its earlier
requested removal. Existing lower Temporal routing remains in place.

Verify old and new frontends with all shared stylesheet imports: 50 trip cards,
wrapped large text, list scrolling, no duplicate console controls, same-frame
console and return navigation, one browser tab and an unchanged lower iframe.
Merge after checks; do not deploy or restart stations.
