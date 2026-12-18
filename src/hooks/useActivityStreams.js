import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { fetchStreamsForActivity } from '../services/stravaSyncService';
import { stravaCacheCutoff } from '../services/stravaCacheService';

const STREAM_COLUMNS = 'time_s, distance_m, heartrate, cadence, velocity_mps, altitude_m, fetched_at';

/**
 * Loads the streams of a cached Strava activity from `activity_streams` (only when fetched in the
 * last 7 days). When missing and `canBackfill` is set, asks the server to fetch them once, then
 * re-reads.
 *
 * @param {string|null} activityId - `activities.id` (uuid), not the Strava id
 * @param {{ athleteId?: string, canBackfill?: boolean }} [opts]
 * @returns {{streams:Object|null, loading:boolean, error:Object|null, refetch:Function}}
 */
export default function useActivityStreams(activityId, opts = {}) {
  const { athleteId = null, canBackfill = true } = opts;
  const [streams, setStreams] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!activityId) {
        setStreams(null);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);
      setStreams(null);

      const queryStream = async () => {
        const { data, error: qErr } = await supabase
          .from('activity_streams')
          .select(STREAM_COLUMNS)
          .eq('activity_id', activityId)
          .gte('fetched_at', stravaCacheCutoff())
          .maybeSingle();
        return { data, error: qErr };
      };

      let { data, error: qErr } = await queryStream();
      if (cancelled) return;

      if (!qErr && !data && canBackfill && athleteId) {
        const { error: fetchErr } = await fetchStreamsForActivity(activityId);
        if (cancelled) return;
        if (fetchErr) {
          setLoading(false);
          setError({
            code: fetchErr.code === 'reauth_required' ? 'unauthorized' : 'no_streams',
            message: fetchErr.message || 'No se pudieron cargar los streams',
          });
          return;
        }
        ({ data, error: qErr } = await queryStream());
        if (cancelled) return;
      }

      if (qErr) {
        setLoading(false);
        setError({ code: 'query_error', message: qErr.message });
        return;
      }

      if (!data) {
        setLoading(false);
        setError({ code: 'no_streams', message: 'No hay streams para esta actividad' });
        return;
      }

      const toArr = (v) => (Array.isArray(v) ? v : null);

      setStreams({
        time: toArr(data.time_s),
        distance: toArr(data.distance_m),
        heartrate: toArr(data.heartrate),
        cadence: toArr(data.cadence),
        altitude: toArr(data.altitude_m),
        velocity_smooth: toArr(data.velocity_mps),
        grade_smooth: null,
        temp: null,
        moving: null,
      });
      setLoading(false);
      setError(null);
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [activityId, athleteId, canBackfill, reloadKey]);

  return { streams, loading, error, refetch };
}
