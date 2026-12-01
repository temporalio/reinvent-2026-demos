"""End owned harness sessions without model calls or hard termination of the root."""
import asyncio
import uuid

from temporalio.client import WorkflowExecutionStatus
from temporalio.worker import Worker
from temporal_agent_harness.harness.agent_protocol import (
    AgentConfig, AgentMessage, AgentMessageReply, SEND_AGENT_MESSAGE_UPDATE,
)
from temporal_agent_harness.plugin import AgentHarnessPlugin

from agent_harness_demo import web
from agent_harness_demo.ziggy import activities
from agent_harness_demo.ziggy.workflow import ZiggyDynamicAgentWorkflow
from tests.test_web_isolation import api, temporal  # noqa: F401 - pytest fixtures
from tests.ziggy._subagent_e2e_parent import ApprovalGatedSubagentParentWorkflow


async def wait_closed(handle):
    for _ in range(100):
        description = await handle.describe()
        if description.status != WorkflowExecutionStatus.RUNNING:
            return description.status
        await asyncio.sleep(.05)
    raise AssertionError('Trip did not finish after cancellation')


async def test_finish_is_owned_confirmed_and_idempotent(api, temporal):
    queue = 'finish-idle-' + uuid.uuid4().hex[:8]
    as_user = api(queue)
    workflow_id = web.prefix_for('alice') + 'idle'
    async with Worker(temporal, task_queue=queue, workflows=[ZiggyDynamicAgentWorkflow],
                      plugins=[AgentHarnessPlugin(tools=activities.ALL_TOOLS)]):
        handle = await temporal.start_workflow('ZiggyDynamicAgent', AgentConfig(), id=workflow_id, task_queue=queue)
        async with as_user('bob') as bob, as_user('alice') as alice:
            assert (await bob.post(f'/api/sessions/{workflow_id}/finish')).status_code == 404
            assert (await handle.describe()).status == WorkflowExecutionStatus.RUNNING
            response = await alice.post(f'/api/sessions/{workflow_id}/finish')
            assert response.status_code in (200, 202)
            assert await wait_closed(handle) == WorkflowExecutionStatus.CANCELED
            again = await alice.post(f'/api/sessions/{workflow_id}/finish')
            assert again.status_code == 200
            assert again.json()['closed'] is True
            assert again.json()['execution_status'] == 'CANCELED'


async def test_finish_cancels_active_turn_and_closes_child_agent(api, temporal):
    queue = 'finish-gated-' + uuid.uuid4().hex[:8]
    as_user = api(queue)
    workflow_id = web.prefix_for('alice') + 'waiting'
    async with Worker(temporal, task_queue=queue,
                      workflows=[ApprovalGatedSubagentParentWorkflow, ZiggyDynamicAgentWorkflow],
                      plugins=[AgentHarnessPlugin(tools=activities.ALL_TOOLS)]):
        handle = await temporal.start_workflow(ApprovalGatedSubagentParentWorkflow.run, AgentConfig(),
                                               id=workflow_id, task_queue=queue)
        await handle.execute_update(SEND_AGENT_MESSAGE_UPDATE,
            AgentMessage(type='drive', payload={'task_queue':queue,'scripts':['1 + 1']}),
            result_type=AgentMessageReply)
        child_id = None
        for _ in range(100):
            history = await handle.fetch_history()
            for event in history.events:
                if event.HasField('child_workflow_execution_started_event_attributes'):
                    child_id = event.child_workflow_execution_started_event_attributes.workflow_execution.workflow_id
            if child_id:
                break
            await asyncio.sleep(.05)
        assert child_id, 'The harness did not start its real child agent'
        child = temporal.get_workflow_handle(child_id)
        assert (await child.describe()).status == WorkflowExecutionStatus.RUNNING
        async with as_user('alice') as alice:
            response = await alice.post(f'/api/sessions/{workflow_id}/finish')
            assert response.status_code in (200, 202)
            assert await wait_closed(handle) == WorkflowExecutionStatus.CANCELED
            assert await wait_closed(child) != WorkflowExecutionStatus.RUNNING
            state = (await alice.get(f'/api/workflow-status/{workflow_id}')).json()
            assert state['closed'] is True


async def test_finish_stops_an_inflight_activity(api, temporal):
    from tests import _finish_activity_workflow as work
    queue = 'finish-activity-' + uuid.uuid4().hex[:8]
    as_user = api(queue)
    work.started, work.stopped = asyncio.Event(), asyncio.Event()
    async with Worker(temporal, task_queue=queue, workflows=[work.FinishActivityWorkflow],
                      activities=[work.wait_for_finish]):
        handle = await temporal.start_workflow(work.FinishActivityWorkflow.run,
            id=web.prefix_for('alice')+'activity', task_queue=queue)
        await asyncio.wait_for(work.started.wait(), timeout=5)
        async with as_user('alice') as alice:
            response = await alice.post(f'/api/sessions/{handle.id}/finish')
            assert response.status_code in (200, 202)
            await asyncio.wait_for(work.stopped.wait(), timeout=5)
            assert await wait_closed(handle) == WorkflowExecutionStatus.CANCELED
