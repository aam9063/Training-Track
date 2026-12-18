import { useState, useEffect } from 'react';
import { getStravaConnection } from '../services/stravaService';

/**
 * Strava is a display-only import (list + map). Its data must never be analysed, aggregated into
 * metrics or derived values (VDOT, personal bests, max HR), or reach the AI layer (Strava API Policy
 * 5.3/5.10), so this hook only reports whether Strava is linked and returns no metrics.
 * Metrics come from intervals.icu data (T12).
 */
export default function useStravaMetrics(profileId) {
  const [loading, setLoading] = useState(true);
  const [stravaConnected, setStravaConnected] = useState(false);
  const [weekFilter, setWeekFilter] = useState(8);

  useEffect(() => {
    let cancelled = false;
    getStravaConnection(profileId)
      .then(({ connected }) => {
        if (!cancelled) setStravaConnected(connected);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  return {
    loading,
    stravaConnected,
    stravaMetrics: null,
    bestEfforts: [],
    stravaStats: null,
    weekFilter,
    setWeekFilter,
    rawActivities: [],
  };
}
