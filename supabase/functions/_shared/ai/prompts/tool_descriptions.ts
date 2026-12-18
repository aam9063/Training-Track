// Model-facing tool descriptions (English for every locale: the model answers in the athlete's
// language per the system prompt). Parameter schemas live in tools.ts.

export const TOOL_DESCRIPTIONS_VERSION = 'tools@2026-12-18.1'

export type ToolName =
  | 'get_activities'
  | 'get_activity'
  | 'get_calendar'
  | 'search_library'
  | 'get_wellness'
  | 'propose_plan'
  | 'move_session'

export const TOOL_DESCRIPTIONS: Readonly<Record<ToolName, string>> = {
  get_activities:
    "List the athlete's synced activities (intervals.icu only), newest first. Optional date range (YYYY-MM-DD, athlete's dates) and sport filter.",
  get_activity:
    'Get one activity by id with its summary fields and, when available, the metrics already computed by the app for it.',
  get_calendar:
    "Get the athlete's planned sessions and completed activities between two dates (YYYY-MM-DD, at most 62 days).",
  search_library:
    'Search the curated workout library by text and filters (sport, phase, max duration). Returns session ids to cite in proposals.',
  get_wellness:
    "Get the athlete's physiological profile (max and resting HR, FTP, threshold pace, weight). Daily wellness is not available yet.",
  propose_plan:
    'Propose a training plan draft built from library sessions. The app shows it to the athlete, who must accept it; nothing is saved by this call.',
  move_session:
    'Propose moving one planned session to another date. The athlete must confirm it in the app; nothing is changed by this call.',
}
