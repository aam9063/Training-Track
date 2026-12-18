// Every model-facing text of the AI module lives under prompts/. Each prompt file exports a
// PROMPT_VERSION; store it with what the prompt produced (analyses.prompt_version, logs).

export {
  STRUCTURED_RETRY_PROMPT_VERSION,
  formatPace,
  normalizeLocale,
  renderAthleteFacts,
  structuredRetryMessage,
} from './shared.ts'
export type { AthletePromptContext, Locale, RenderedPrompt } from './shared.ts'
export { CHAT_SYSTEM_PROMPT_VERSION, chatSystemPrompt } from './chat_system.ts'
export type { ChatSystemInput } from './chat_system.ts'
export { PLAN_GENERATOR_PROMPT_VERSION, planGeneratorSystemPrompt, planGeneratorUserMessage } from './plan_generator.ts'
export type { PlanGeneratorInput, LibraryCandidate } from './plan_generator.ts'
export {
  ACTIVITY_ANALYSIS_PROMPT_VERSION,
  activityAnalysisSystemPrompt,
  activityAnalysisUserMessage,
} from './activity_analysis.ts'
export type { ActivityAnalysisInput } from './activity_analysis.ts'
export { TOOL_DESCRIPTIONS, TOOL_DESCRIPTIONS_VERSION } from './tool_descriptions.ts'
export type { ToolName } from './tool_descriptions.ts'
