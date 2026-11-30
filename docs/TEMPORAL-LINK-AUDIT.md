# Booth Temporal link audit

Every owned demo iframe has a launcher-level link guard. It strips new-tab targets, routes recognized Temporal UI addresses onto the configured same-origin proxy and selects the bottom Temporal UI tab. The guard observes links created after load and prevents alternate-click and context-menu escapes. A missing UI configuration selects the unavailable panel instead of navigating the demo.

| Demo | Entry points checked |
| --- | --- |
| Money Transfer | Header namespace link and backstage execution link |
| Tacos | Backstage execution link and Temporal insights link; nested top-panel embed disabled in booth mode |
| Data Pipeline | Progress-page workflow link and progress announcements |
| Loan | Loading and result workflow-ID links |
| No Roads | View workflow and View one workflow from this burst |
| Travel Agent | Workflow link and dynamically rendered workflow addresses |
| Agentic SDLC | Event History, Open in Temporal, pending-Activity links and rendered workflow addresses |
| AgentCore | Top Temporal UI link |
| Photo Booth | Processing and result workflow references |
| Flight Simulator | HUD workflow reference |
| AgentCore video / staff whiteboard | No Temporal execution links |

Flight and Photo inspections reveal the normal bottom panel without remounting their live iframe. A return button restores the full demo area.

Validation used synthetic API responses, not live workflow creation. Both real No Roads buttons and the SDLC Temporal link selected their exact workflow/run in the bottom frame, with one browser tab and an unchanged top demo URL. Flight and Photo iframe identities survived inspection. The photographed SDLC header and version-card cases had no overlap or horizontal content overflow at 1080×1920 and 2160×3840 booth viewports. Physical booth rollout remains a staff step.
