export type BusinessPoint = {label:string;text:string}
export type BusinessStory = {headline:string;summary:string;detail:string;bullets:BusinessPoint[]}

/** Concise booth outcomes; retain each demo’s simulation and preview boundaries. */
export const businessStories:Record<string,BusinessStory> = {
  "tacos": {
    headline:"Keep orders moving through outages.",
    summary:"Coordinate payment, preparation and fulfillment with less recovery code.",
    detail:"Try a kitchen outage, then restore the connection.",
    bullets:[
      {label:"Recover",text:"Resume the failed kitchen step without restarting the order."},
      {label:"Include people",text:"Wait for staff to mark an order ready."},
      {label:"Customer proof",text:"Yum! Brands reported using 10 times less code."},
    ],
  },
  "money-transfer": {
    headline:"Keep payments moving across services.",
    summary:"One recoverable process for validation, withdrawal, deposit and notification.",
    detail:"Application idempotency keys protect retryable account operations.",
    bullets:[
      {label:"Recover",text:"Continue when a partner service returns."},
      {label:"Stay in control",text:"Wait for approval or run defined compensation steps."},
      {label:"Customer proof",text:"JPMorgan Chase coordinates payment workflows with Temporal."},
    ],
  },
  "data-pipeline": {
    headline:"Recover the pipeline. Keep completed work.",
    summary:"Spend less time building retry and recovery machinery.",
    detail:"Try “Fix code and resume” after a recoverable failure.",
    bullets:[
      {label:"Resume",text:"Continue the same job after a failed stage or code fix."},
      {label:"Keep your tools",text:"Coordinate existing APIs and processing code."},
      {label:"Include people",text:"Wait for a review without losing completed work."},
    ],
  },
  "loan": {
    headline:"Make AI-assisted reviews accountable.",
    summary:"Coordinate specialist agents and human decisions in one process.",
    detail:"LENNY recommends; you decide. Applicant data is simulated.",
    bullets:[
      {label:"Combine checks",text:"Bring fraud, identity, employment and income assessments together."},
      {label:"Keep oversight",text:"Wait for a reviewer’s final decision."},
      {label:"Recover",text:"Resume with recorded specialist results."},
    ],
  },
  "no-roads": {
    headline:"Handle bursts. Keep work durable.",
    summary:"Let compute start and stop while the process continues.",
    detail:"Hosted: Lambda workers (Public Preview). Local: conventional workers.",
    bullets:[
      {label:"Absorb demand",text:"Queue jobs durably as workers process the backlog."},
      {label:"Separate compute",text:"Retain progress between Lambda invocations."},
      {label:"See the backlog",text:"Compare queued work with worker throughput."},
    ],
  },
  "agent-harness": {
    headline:"Turn an AI request into a journey.",
    summary:"Coordinate research, tool calls and decisions around the model.",
    detail:"Flight and hotel bookings are simulated.",
    bullets:[
      {label:"Keep oversight",text:"Wait for approval before gated actions."},
      {label:"Recover",text:"Use recorded results after worker or provider interruptions."},
      {label:"Keep your model",text:"Your code defines the agent’s behavior."},
    ],
  },
  "agentic-sdlc": {
    headline:"Ship agent-built changes with oversight.",
    summary:"Connect planning, coding, tests, review and release.",
    detail:"The demo uses a dedicated GitHub sandbox.",
    bullets:[
      {label:"Recover",text:"Retain progress through restarts and provider interruptions."},
      {label:"Keep accountability",text:"Wait for human review and release approvals."},
      {label:"Customer proof",text:"Cursor uses Temporal for cloud coding agents."},
    ],
  },
  "agentcore-research": {
    headline:"Let agents wait. Free the compute.",
    summary:"Coordinate incident response, tools and human approval.",
    detail:"Strands: Public Preview. AgentCore Runtime support: pre-release.",
    bullets:[
      {label:"Free capacity",text:"Drain the worker while repair approval is pending."},
      {label:"Resume",text:"A replacement worker uses recorded model and tool results."},
      {label:"See progress",text:"Inspect history without waking the agent worker."},
    ],
  },
  "flight-simulator": {
    headline:"Keep the experience responsive.",
    summary:"Separate the interactive game from its durable backend process.",
    detail:"The browser renders the flight; Temporal coordinates the backend.",
    bullets:[
      {label:"Record progress",text:"Keep accepted flight events and score snapshots."},
      {label:"Recover",text:"Restore from the last accepted snapshot."},
      {label:"Finish reliably",text:"Process events and submit leaderboard results through Activities."},
    ],
  },
  "photo-booth": {
    headline:"Deliver the AI experience to the inbox.",
    summary:"Coordinate image generation, composition and email delivery.",
    detail:"OpenAI uses Temporal for multi-step AI workflows, including image generation.",
    bullets:[
      {label:"Work in parallel",text:"Generate four images in separate Activities."},
      {label:"Recover",text:"Retry failed calls while keeping completed images."},
      {label:"Wait for people",text:"Retain progress until the email address arrives."},
    ],
  },
}
