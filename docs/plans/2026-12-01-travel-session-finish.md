# End a simulated travel session

Trip-history buttons must not shrink inside the scrolling list. Let them grow to
fit wrapping text, reduce their font slightly, and retain all trip details.

Booking currently leaves the conversational agent open, with a default 24-hour
execution timeout. Add Pretend the Trip is Over while viewing an open trip. This
requests cancellation through an owner-scoped API and disables further interaction
while waiting for Temporal to confirm closure. Then return to the trip list,
retaining the ended trip for review. Existing open trips use the same action.

The harness close signal drains an active turn; it does not interrupt it. The new
finish endpoint requests cooperative Workflow cancellation so pending Activities
and child agents stop. It does not terminate the root or claim bookings were
reversed. The UI does not announce success before the Workflow is closed.

Validate with a local Temporal server and provider-free agents: idle session,
active turn waiting for approval, child-agent closure, in-flight Activity,
repeat finish and ownership refusal. Build and merge only; rollout is deferred.
