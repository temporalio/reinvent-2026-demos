// The story the console tells, shared with the deck (deck/outline.md) and docs/story.md.
// Live run metrics come from the running system.

import type { Criterion } from "./api";

export const ACTS = [
  { key: "result", label: "The result" },
  { key: "why", label: "Why agentic SDLC" },
  { key: "hard", label: "Why it's hard" },
  { key: "live", label: "Live run" },
  { key: "change", label: "Change the pipeline" },
  { key: "proof", label: "Proof" },
] as const;
export type ActKey = (typeof ACTS)[number]["key"];

export const LIFECYCLE = ["Plan", "Code", "Test", "Review", "Release", "Operate"];

export interface CriterionInfo {
  id: Criterion;
  title: string; // what a team needs proven, in its words
  problem: string; // what goes wrong without it
  beat: string; // what the audience sees in the live run
  temporal: string; // the Temporal feature that resolves it
}

export const CRITERIA: CriterionInfo[] = [
  {
    id: "D1",
    title: "An agent crash loses no work and re-spends no tokens",
    problem: "A coding agent dies 15 minutes into a task. You start over and pay for every model call again.",
    beat: "The worker crashes while an agent fixes a broken upgrade. The agent continues on a new worker from its last completed step.",
    temporal: "Model and tool calls are Activities; Event History keeps the ones that finished",
  },
  {
    id: "D2",
    title: "Humans stay accountable without babysitting",
    problem: "Approvals take hours. A script holding a process open for a reviewer is a process waiting to crash.",
    beat: "The run waits for a reviewer to approve its deployments in GitHub's UI, for minutes or days, using no compute. GitHub decides who may; the agent's required check holds each PR.",
    temporal: "Durable waits answered by Signals from GitHub's webhooks",
  },
  {
    id: "D3",
    title: "Parallel agents, flaky APIs and spend stay under control",
    problem: "Four agents cost four times as much, and every provider and API rate limits you.",
    beat: "Coding agents run in parallel. One is rate limited and retries while the others keep going. The run stops at its budget until someone replies /continue.",
    temporal: "Child Workflows, Retry Policies, and a budget the Workflow enforces",
  },
  {
    id: "D4",
    title: "A bad change in production is caught and undone",
    problem: "Agents ship more changes, faster. Without a canary and a way back, a bad one reaches every customer.",
    beat: "The canary fails its checks. The pipeline stops its traffic, reverts the merge and reopens the issue.",
    temporal: "Durable timers and a saga of compensations",
  },
  {
    id: "D5",
    title: "The pipeline can change while runs are in flight",
    problem: "Teams change agents, prompts and stages every week. A run that started yesterday mustn't pick up today's change halfway.",
    beat: "A v2 rollout adds a security agent. Running work finishes on v1; new runs, in every session, get the new stage.",
    temporal: "Worker Versioning with Pinned Workflows",
  },
  {
    id: "D6",
    title: "Every agent action is auditable",
    problem: "Agent sprawl, inherited credentials, no record of which agent did what.",
    beat: "A dependency repair in Temporal shows the diagnosis, every model and tool call, the fix, the PR rewrite and the review, in order.",
    temporal: "Event History",
  },
  {
    id: "D7",
    title: "People can steer agents mid-flight without starting over",
    problem: "An approve-or-reject button makes a person a gatekeeper. Developers need to redirect agents where they already work, and a new requirement mustn't mean starting from scratch.",
    beat: "People answer the planner on the issue, steer the coders with an issue comment while they work, and comment on the PR. Feedback is fixed on the spot; a new requirement sends the run back to planning.",
    temporal: "Signals from GitHub's webhooks; the Workflow routes each comment to the right agent",
  },
];

export const RECAP = [
  "A crashed worker cost seconds, not the agent's work.",
  "People approved the plan and the release, on their own schedule.",
  "Agents worked in parallel and retried through rate limits, inside a budget the Workflow enforces.",
  "A bad canary was rolled back and reported without anyone paging in.",
  "The pipeline itself changed while work was in flight.",
  "Developers steered the agents in GitHub comments, and nobody had to start over.",
  "Every step is on the record.",
];
