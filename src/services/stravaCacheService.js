import { supabase } from '../lib/supabase';

/**
 * Read side of the display-only Strava import. Rows live in `activities` with provider 'strava'
 * (source 'strava_display', never AI-eligible) and are written only by the strava-* edge functions.
 * Rows fetched more than STRAVA_CACHE_MAX_AGE_DAYS ago are never served (Strava API Policy 6.2);
 * the database purges them hourly.
 */
export const STRAVA_CACHE_MAX_AGE_DAYS = 7;

const ACTIVITY_COLUMNS =
  'id, provider_activity_id, sport, name, started_at, duration_s, distance_m, elevation_gain_m, avg_hr, max_hr, avg_power_w, avg_speed_mps, calories, cadence, polyline, fetched_at';

const STRAVA_TYPE_BY_SPORT = {
  running: 'Run',
  cycling: 'Ride',
  swimming: 'Swim',
  walking: 'Walk',
  hiking: 'Hike',
  strength: 'WeightTraining',
  other: 'Workout',
};

/** Oldest `fetched_at` that may still be shown, as an ISO string. */
export const stravaCacheCutoff = (now = new Date()) =>
  new Date(now.getTime() - STRAVA_CACHE_MAX_AGE_DAYS * 86_400_000).toISOString();

const num = (value) => (value === null || value === undefined ? null : Number(value));

/** Maps an `activities` row to the Strava-API-like shape the existing screens expect. */
const mapRowToActivity = (row) => {
  const type = STRAVA_TYPE_BY_SPORT[row.sport] || 'Workout';
  return {
    id: row.provider_activity_id,
    internal_id: row.id,
    name: row.name,
    type,
    sport_type: type,
    start_date: row.started_at,
    start_date_local: row.started_at,
    distance: num(row.distance_m) ?? 0,
    moving_time: row.duration_s ?? 0,
    elapsed_time: row.duration_s ?? 0,
    total_elevation_gain: num(row.elevation_gain_m) ?? 0,
    average_speed: num(row.avg_speed_mps),
    max_speed: null,
    average_heartrate: num(row.avg_hr),
    max_heartrate: num(row.max_hr),
    average_cadence: num(row.cadence),
    average_watts: num(row.avg_power_w),
    calories: row.calories,
    has_heartrate: row.avg_hr !== null && row.avg_hr !== undefined,
    map: { summary_polyline: row.polyline },
    polyline: row.polyline,
    fetched_at: row.fetched_at,
  };
};

const stravaRows = (athleteId) =>
  supabase
    .from('activities')
    .select(ACTIVITY_COLUMNS)
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .gte('fetched_at', stravaCacheCutoff());

/**
 * Cached Strava activities of the athlete (fetched in the last 7 days), newest first.
 * @param {string} athleteId
 * @param {{ after?: Date|string, before?: Date|string, limit?: number }} [options]
 */
export const getCachedActivities = async (athleteId, options = {}) => {
  if (!athleteId) return [];
  const { after, before, limit } = options;
  let query = stravaRows(athleteId).order('started_at', { ascending: false });
  if (after) query = query.gte('started_at', after instanceof Date ? after.toISOString() : after);
  if (before) query = query.lte('started_at', before instanceof Date ? before.toISOString() : before);
  if (limit) query = query.limit(limit);

  const { data, error } = await query;
  if (error) {
    console.error('Error fetching cached Strava activities:', error);
    return [];
  }
  return (data || []).map(mapRowToActivity);
};

/**
 * One cached Strava activity by its Strava id, or null when missing or older than 7 days.
 */
export const getCachedActivityByStravaId = async (athleteId, stravaId) => {
  if (!athleteId || !stravaId) return null;
  const { data, error } = await stravaRows(athleteId)
    .eq('provider_activity_id', String(stravaId))
    .maybeSingle();
  if (error || !data) return null;
  return mapRowToActivity(data);
};

/**
 * Number of Strava activities currently cached for the athlete.
 */
export const getCachedActivityCount = async (athleteId) => {
  if (!athleteId) return 0;
  const { count, error } = await supabase
    .from('activities')
    .select('id', { count: 'exact', head: true })
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .gte('fetched_at', stravaCacheCutoff());
  if (error) {
    console.error('Error counting cached Strava activities:', error);
    return 0;
  }
  return count || 0;
};

/**
 * Last successful Strava import (`connections.last_sync_at`).
 */
export const getLastSync = async (athleteId) => {
  if (!athleteId) return null;
  const { data, error } = await supabase
    .from('connections')
    .select('last_sync_at')
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .maybeSingle();
  if (error || !data) return null;
  return data.last_sync_at;
};
