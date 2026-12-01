"""Provider-free work used to verify cooperative cancellation of active Activities."""
import asyncio
from datetime import timedelta
from temporalio import activity, workflow

started = None
stopped = None


@activity.defn
async def wait_for_finish():
    started.set()
    try:
        while True:
            activity.heartbeat()
            await asyncio.sleep(.05)
    finally:
        stopped.set()


@workflow.defn
class FinishActivityWorkflow:
    @workflow.run
    async def run(self):
        await workflow.execute_activity(wait_for_finish,
            start_to_close_timeout=timedelta(minutes=10),
            heartbeat_timeout=timedelta(seconds=1),
            cancellation_type=workflow.ActivityCancellationType.WAIT_CANCELLATION_COMPLETED)
