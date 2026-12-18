import { supabase } from '../lib/supabase';
import { fetchStravaActivityDetail, importStravaActivities } from './stravaService';
import { getCachedActivityCount, stravaCacheCutoff } from './stravaCacheService';

/**
 * Display-only Strava sync. Every call goes through the strava-fetch-streams edge function with the
 * user's JWT; the browser never talks to the Strava API and never holds Strava tokens.
 */

const MAX_IMPORT_DAYS = 90;

const toSyncError = (error) =>
  Object.assign(new Error(error.message || 'Error de sincronización con Strava'), {
    code: error.code,
    retryAfter: error.retryAfter,
  });

/**
 * Imports the last 30 days of Strava activities (server default).
 * @returns {Promise<{ newCount: number, totalCached: number }>}
 */
export const incrementalSync = async (athleteId) => {
  const { data, error } = await importStravaActivities();
  if (error) console.error('Strava import failed:', error.code);
  const totalCached = await getCachedActivityCount(athleteId);
  return { newCount: data?.imported ?? 0, totalCached };
};

/**
 * Imports the widest window the server allows (90 days). Throws on failure.
 * @returns {Promise<{ totalSynced: number }>}
 */
export const fullHistoricalSync = async (athleteId, onProgress) => {
  onProgress?.({ total: 0 });
  const { data, error } = await importStravaActivities(MAX_IMPORT_DAYS);
  if (error) throw toSyncError(error);
  onProgress?.({ total: data?.imported ?? 0 });
  return { totalSynced: data?.imported ?? 0 };
};

/**
 * Refreshes one cached Strava activity (route + streams) by its `activities.id`.
 * Laps, splits and best efforts are not imported in display-only mode.
 */
export const fetchActivityDetailById = async (activityDbId) => {
  if (!activityDbId) {
    return { data: null, error: { code: 'invalid_input', message: 'activityDbId requerido' } };
  }
  const { error } = await fetchStravaActivityDetail(activityDbId);
  if (error) return { data: null, error };
  return { data: { hasSplits: false, hasLaps: false, hasBestEfforts: false }, error: null };
};

/**
 * Ensures streams exist for a cached Strava activity: reads `activity_streams` first and asks the
 * server to fetch them when missing or older than 7 days.
 * @param {string} activityId - `activities.id` (uuid)
 */
export const fetchStreamsForActivity = async (activityId) => {
  if (!activityId) {
    return { data: null, error: { code: 'invalid_input', message: 'activityId requerido' } };
  }

  const { data: cached, error: cacheErr } = await supabase
    .from('activity_streams')
    .select('activity_id')
    .eq('activity_id', activityId)
    .gte('fetched_at', stravaCacheCutoff())
    .maybeSingle();
  if (!cacheErr && cached) return { data: { cached: true }, error: null };

  const { data, error } = await fetchStravaActivityDetail(activityId);
  if (error) return { data: null, error };
  if (data?.result !== 'upserted') {
    return { data: null, error: { code: data?.result || 'no_streams', message: 'No hay streams para esta actividad' } };
  }
  return { data: { cached: false }, error: null };
};
