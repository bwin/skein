// The mock gallery's scenarios, in the order its rail shows them.
import { backgroundScenario } from './background'
import { compactionScenario } from './compaction'
import { depthTwoScenario } from './depth-two'
import { minimapCombinedScenario, turnLabelEdgesScenario } from './minimap'
import {
  attachmentPlaygroundScenario,
  queuePlaygroundScenario,
  thinkingPlaygroundScenario,
  tooltipPlaygroundScenario,
} from './playgrounds'
import {
  crewTwoScenario,
  draftScenario,
  firstTurnScenario,
  statesScenario,
} from './shell'
import { replayScenario } from './replay'
import { completedScenario, runningScenario } from './sweep'
import { twoAgentsScenario } from './two-agents'
import type { MockGroup, MockScenario } from './types'

export const MOCK_SCENARIOS: MockScenario[] = [
  runningScenario,
  completedScenario,
  twoAgentsScenario,
  backgroundScenario,
  depthTwoScenario,
  statesScenario,
  draftScenario,
  firstTurnScenario,
  crewTwoScenario,
  compactionScenario,
  queuePlaygroundScenario,
  thinkingPlaygroundScenario,
  attachmentPlaygroundScenario,
  tooltipPlaygroundScenario,
  turnLabelEdgesScenario,
  minimapCombinedScenario,
  replayScenario,
]

export const MOCK_GROUPS: MockGroup[] = [
  'subagents',
  'session shell',
  'components',
]
