/**
 * Strava integration (display-only, decision D1).
 *
 * The browser never holds Strava tokens: linking, imports and disconnect go through the
 * `strava-token-exchange` and `strava-fetch-streams` edge functions with the user's Supabase JWT.
 * Activities are read from the `activities` table (provider 'strava', source 'strava_display'),
 * which is never sent to the AI layer, and only rows fetched in the last 7 days are shown
 * (Strava API Policy 6.2).
 */

import { supabase } from '../lib/supabase';

/**
 * Invokes a Strava edge function with the signed-in user's JWT.
 * Resolves to `{ data, error }` where `error` is `{ code, status, message }`.
 */
const invokeStravaFunction = async (name, body) => {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return { data, error: null };

  const response = error.context;
  let payload = {};
  if (response && typeof response.json === 'function') {
    payload = await response.json().catch(() => ({}));
  }
  return {
    data: null,
    error: {
      code: payload.error || 'network',
      status: response?.status ?? null,
      message: error.message || 'Error al contactar con el servidor',
      retryAfter: payload.retry_after ?? null,
    },
  };
};

/**
 * Asks the server for the Strava authorize URL (with a state sealed for this user).
 * @returns {Promise<{ url: string | null, error: object | null }>}
 */
export const startStravaConnect = async () => {
  const { data, error } = await invokeStravaFunction('strava-token-exchange', { action: 'start' });
  return { url: data?.url ?? null, error };
};

/**
 * Completes the OAuth flow: posts the `code`, `state` and granted `scope` from Strava's redirect.
 * The server exchanges the code and stores the tokens encrypted; only non-secret fields come back.
 */
export const exchangeStravaCode = async ({ code, state, scope }) => {
  const { data, error } = await invokeStravaFunction('strava-token-exchange', {
    action: 'callback',
    code,
    state,
    scope,
  });
  if (error?.code === 'athlete_limit') {
    return {
      data: null,
      error: {
        ...error,
        isLimitError: true,
        userMessage: 'La aplicación ha alcanzado el límite de usuarios de Strava. Inténtalo más adelante.',
      },
    };
  }
  return { data, error };
};

/**
 * Revokes the Strava grant and deletes the athlete's Strava tokens and activities on the server.
 */
export const disconnectStrava = async () => invokeStravaFunction('strava-token-exchange', { action: 'disconnect' });

/**
 * Imports the athlete's recent Strava activities (summaries) on the server.
 * @param {number} [days] - window in days (server default 30, max 90)
 */
export const importStravaActivities = async (days) =>
  invokeStravaFunction('strava-fetch-streams', { action: 'import', ...(days ? { days } : {}) });

/**
 * Refreshes one Strava activity (full route polyline and streams) on the server.
 * @param {string} activityId - `activities.id` (uuid) of a Strava row owned by the caller
 */
export const fetchStravaActivityDetail = async (activityId) =>
  invokeStravaFunction('strava-fetch-streams', { action: 'activity', activity_id: activityId });

/**
 * Reads the athlete's Strava connection (no secrets) through RLS.
 * @returns {Promise<{ connected: boolean, status: string | null, lastSyncAt: string | null }>}
 */
export const getStravaConnection = async (athleteId) => {
  if (!athleteId) return { connected: false, status: null, lastSyncAt: null };
  const { data, error } = await supabase
    .from('connections')
    .select('status, last_sync_at')
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .maybeSingle();
  if (error || !data) return { connected: false, status: null, lastSyncAt: null };
  return {
    connected: data.status === 'active' || data.status === 'expired',
    status: data.status,
    lastSyncAt: data.last_sync_at,
  };
};

/**
 * Format Strava activity for display
 */
export const formatStravaActivity = (activity) => {
  return {
    id: activity.id,
    // internal_id is `activities.id` (uuid), used by `activity_streams.activity_id`;
    // `id` is the Strava activity id, used for the "View on Strava" link.
    internal_id: activity.internal_id ?? null,
    name: activity.name,
    type: activity.type,
    sport_type: activity.sport_type,
    date: activity.start_date_local,
    distance: activity.distance, // meters
    distanceKm: (activity.distance / 1000).toFixed(2),
    moving_time: activity.moving_time, // seconds
    elapsed_time: activity.elapsed_time, // seconds
    formattedTime: formatDuration(activity.moving_time),
    total_elevation_gain: activity.total_elevation_gain,
    average_speed: activity.average_speed, // m/s
    max_speed: activity.max_speed,
    average_heartrate: activity.average_heartrate,
    max_heartrate: activity.max_heartrate,
    pace: calculatePace(activity.moving_time, activity.distance),
    calories: activity.calories,
    suffer_score: activity.suffer_score,
    has_heartrate: activity.has_heartrate,
    map: activity.map,
    kudos_count: activity.kudos_count,
    achievement_count: activity.achievement_count,
    athlete_count: activity.athlete_count,
  };
};

/**
 * Format duration in seconds to HH:MM:SS
 */
export const formatDuration = (seconds) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${secs}s`;
  }
  return `${minutes}m ${secs}s`;
};

/**
 * Calculate pace (min/km) from time and distance
 */
export const calculatePace = (seconds, meters) => {
  if (!meters || meters === 0) return '-';

  const paceSecsPerKm = seconds / (meters / 1000);
  const paceMin = Math.floor(paceSecsPerKm / 60);
  const paceSec = Math.round(paceSecsPerKm % 60);

  return `${paceMin}:${paceSec.toString().padStart(2, '0')} /km`;
};

/**
 * Get activity type label in Spanish
 */
export const getActivityTypeLabel = (type) => {
  const types = {
    Run: 'Carrera',
    TrailRun: 'Trail',
    VirtualRun: 'Carrera Virtual',
    Walk: 'Caminata',
    Hike: 'Senderismo',
    Ride: 'Ciclismo',
    VirtualRide: 'Ciclismo Virtual',
    Swim: 'Natación',
    WeightTraining: 'Gimnasio',
    Workout: 'Entrenamiento',
    Yoga: 'Yoga',
    CrossFit: 'CrossFit',
    Elliptical: 'Elíptica',
    StairStepper: 'Escaladora',
    Rowing: 'Remo',
    AlpineSki: 'Esquí Alpino',
    BackcountrySki: 'Esquí de Fondo',
    Snowboard: 'Snowboard',
    Soccer: 'Fútbol',
    Tennis: 'Tenis',
  };

  return types[type] || type;
};

/**
 * Calculate aggregated metrics from Strava activities
 * @param {Array} activities - Array of raw Strava activities
 * @returns {Object} Aggregated metrics
 */
export const calculateStravaMetrics = (activities) => {
  if (!activities || activities.length === 0) {
    return {
      totalActivities: 0,
      totalDistance: 0,
      totalTime: 0,
      totalElevation: 0,
      avgPace: null,
      avgHeartrate: null,
      avgDistance: 0,
      longestRun: null,
      fastestPace: null,
      weeklyStats: [],
      activityTypes: {},
    };
  }

  // Filter only running activities for pace calculations
  const runningTypes = ['Run', 'TrailRun', 'VirtualRun'];
  const runningActivities = activities.filter(a => runningTypes.includes(a.type));
  const allActivities = activities;

  // Basic totals
  const totalDistance = allActivities.reduce((sum, a) => sum + (a.distance || 0), 0);
  const totalTime = allActivities.reduce((sum, a) => sum + (a.moving_time || 0), 0);
  const totalElevation = allActivities.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);

  // Running-specific metrics
  const runningDistance = runningActivities.reduce((sum, a) => sum + (a.distance || 0), 0);
  const runningTime = runningActivities.reduce((sum, a) => sum + (a.moving_time || 0), 0);

  // Average pace (only for running)
  const avgPace = runningDistance > 0
    ? calculatePace(runningTime, runningDistance)
    : null;

  // Average heartrate (only running activities with HR data)
  const hrActivities = runningActivities.filter(a => a.average_heartrate);
  const avgHeartrate = hrActivities.length > 0
    ? Math.round(hrActivities.reduce((sum, a) => sum + a.average_heartrate, 0) / hrActivities.length)
    : null;

  // Longest run
  const longestRun = runningActivities.length > 0
    ? runningActivities.reduce((max, a) => a.distance > max.distance ? a : max, runningActivities[0])
    : null;

  // Fastest pace (min 1km distance to be meaningful)
  const meaningfulRuns = runningActivities.filter(a => a.distance >= 1000);
  const fastestPace = meaningfulRuns.length > 0
    ? meaningfulRuns.reduce((fastest, a) => {
        const pace = a.moving_time / (a.distance / 1000);
        const fastestPaceVal = fastest.moving_time / (fastest.distance / 1000);
        return pace < fastestPaceVal ? a : fastest;
      }, meaningfulRuns[0])
    : null;

  // Activity types breakdown
  const activityTypes = allActivities.reduce((types, a) => {
    const type = a.type || 'Other';
    if (!types[type]) {
      types[type] = { count: 0, distance: 0, time: 0 };
    }
    types[type].count++;
    types[type].distance += a.distance || 0;
    types[type].time += a.moving_time || 0;
    return types;
  }, {});

  // Weekly breakdown (last 4 weeks) - running only
  const weeklyStats = calculateWeeklyStats(runningActivities);

  // Per-sport distance breakdown
  const sportBreakdown = {};
  const cyclingTypes = ['Ride', 'VirtualRide'];
  const swimTypes = ['Swim'];
  const gymTypes = ['WeightTraining', 'Workout', 'CrossFit', 'Yoga'];

  const cyclingActivities = allActivities.filter(a => cyclingTypes.includes(a.type));
  const swimActivities = allActivities.filter(a => swimTypes.includes(a.type));
  const gymActivitiesArr = allActivities.filter(a => gymTypes.includes(a.type));

  if (runningActivities.length > 0) {
    sportBreakdown.running = {
      count: runningActivities.length,
      distanceKm: (runningDistance / 1000).toFixed(1),
      time: runningTime,
      timeFormatted: formatDuration(runningTime),
      elevation: Math.round(runningActivities.reduce((s, a) => s + (a.total_elevation_gain || 0), 0)),
    };
  }
  if (cyclingActivities.length > 0) {
    const dist = cyclingActivities.reduce((s, a) => s + (a.distance || 0), 0);
    const time = cyclingActivities.reduce((s, a) => s + (a.moving_time || 0), 0);
    sportBreakdown.cycling = {
      count: cyclingActivities.length,
      distanceKm: (dist / 1000).toFixed(1),
      time,
      timeFormatted: formatDuration(time),
      elevation: Math.round(cyclingActivities.reduce((s, a) => s + (a.total_elevation_gain || 0), 0)),
      avgSpeedKmh: dist > 0 ? ((dist / 1000) / (time / 3600)).toFixed(1) : '0',
    };
  }
  if (swimActivities.length > 0) {
    const dist = swimActivities.reduce((s, a) => s + (a.distance || 0), 0);
    const time = swimActivities.reduce((s, a) => s + (a.moving_time || 0), 0);
    sportBreakdown.swimming = {
      count: swimActivities.length,
      distanceM: Math.round(dist),
      distanceKm: (dist / 1000).toFixed(1),
      time,
      timeFormatted: formatDuration(time),
      pacePer100m: dist > 0 ? formatDuration(Math.round(time / (dist / 100))) : '-',
    };
  }
  if (gymActivitiesArr.length > 0) {
    const time = gymActivitiesArr.reduce((s, a) => s + (a.moving_time || 0), 0);
    sportBreakdown.gym = {
      count: gymActivitiesArr.length,
      time,
      timeFormatted: formatDuration(time),
      avgDuration: formatDuration(Math.round(time / gymActivitiesArr.length)),
    };
  }

  return {
    totalActivities: allActivities.length,
    totalDistance,
    totalDistanceKm: (totalDistance / 1000).toFixed(1),
    runningDistanceKm: (runningDistance / 1000).toFixed(1),
    totalTime,
    totalTimeFormatted: formatDuration(totalTime),
    totalElevation: Math.round(totalElevation),
    avgPace,
    avgHeartrate,
    avgDistance: allActivities.length > 0 ? totalDistance / allActivities.length : 0,
    avgDistanceKm: allActivities.length > 0 ? (totalDistance / allActivities.length / 1000).toFixed(1) : '0',
    sportBreakdown,
    longestRun: longestRun ? {
      name: longestRun.name,
      distance: longestRun.distance,
      distanceKm: (longestRun.distance / 1000).toFixed(2),
      date: longestRun.start_date_local,
    } : null,
    fastestPace: fastestPace ? {
      name: fastestPace.name,
      pace: calculatePace(fastestPace.moving_time, fastestPace.distance),
      distance: fastestPace.distance,
      date: fastestPace.start_date_local,
    } : null,
    weeklyStats,
    activityTypes,
    runningActivities: runningActivities.length,
  };
};

/**
 * Calculate weekly statistics from activities
 * @param {Array} activities - Array of Strava activities
 * @returns {Array} Weekly stats for last 4 weeks
 */
const calculateWeeklyStats = (activities) => {
  const weeks = [];
  const now = new Date();

  for (let i = 0; i < 4; i++) {
    const weekEnd = new Date(now);
    weekEnd.setDate(weekEnd.getDate() - (i * 7));
    weekEnd.setHours(23, 59, 59, 999);

    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekStart.getDate() - 6);
    weekStart.setHours(0, 0, 0, 0);

    const weekActivities = activities.filter(a => {
      const activityDate = new Date(a.start_date_local);
      return activityDate >= weekStart && activityDate <= weekEnd;
    });

    const distance = weekActivities.reduce((sum, a) => sum + (a.distance || 0), 0);
    const time = weekActivities.reduce((sum, a) => sum + (a.moving_time || 0), 0);
    const elevation = weekActivities.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);

    weeks.push({
      weekNumber: i === 0 ? 'Esta semana' : i === 1 ? 'Semana pasada' : `Hace ${i} semanas`,
      weekStart: weekStart.toISOString(),
      weekEnd: weekEnd.toISOString(),
      activities: weekActivities.length,
      distance,
      distanceKm: (distance / 1000).toFixed(1),
      time,
      timeFormatted: formatDuration(time),
      elevation: Math.round(elevation),
    });
  }

  return weeks;
};

/**
 * Calculate period comparison (current vs previous)
 * @param {Array} currentActivities - Activities from current period
 * @param {Array} previousActivities - Activities from previous period
 * @returns {Object} Comparison metrics with percentage changes
 */
export const calculatePeriodComparison = (currentActivities, previousActivities) => {
  const current = {
    distance: currentActivities.reduce((sum, a) => sum + (a.distance || 0), 0),
    time: currentActivities.reduce((sum, a) => sum + (a.moving_time || 0), 0),
    activities: currentActivities.length,
    elevation: currentActivities.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0),
  };

  const previous = {
    distance: previousActivities.reduce((sum, a) => sum + (a.distance || 0), 0),
    time: previousActivities.reduce((sum, a) => sum + (a.moving_time || 0), 0),
    activities: previousActivities.length,
    elevation: previousActivities.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0),
  };

  const calcChange = (curr, prev) => {
    if (prev === 0) return curr > 0 ? 100 : 0;
    return Math.round(((curr - prev) / prev) * 100);
  };

  return {
    current,
    previous,
    changes: {
      distance: calcChange(current.distance, previous.distance),
      time: calcChange(current.time, previous.time),
      activities: calcChange(current.activities, previous.activities),
      elevation: calcChange(current.elevation, previous.elevation),
    },
  };
};

/**
 * Extract best efforts/personal bests from Strava activities
 * Looks for standard distances: 1km, 5km, 10km, Half Marathon, Marathon
 * @param {Array} activities - Array of raw Strava activities with best_efforts
 * @returns {Array} Best efforts sorted by distance
 */
export const extractBestEfforts = (activities) => {
  if (!activities || activities.length === 0) return [];

  // Standard distances we want to track (in meters)
  const targetDistances = [
    { name: '1 km', meters: 1000, tolerance: 50 },
    { name: '1 Milla', meters: 1609, tolerance: 50 },
    { name: '5 km', meters: 5000, tolerance: 100 },
    { name: '10 km', meters: 10000, tolerance: 200 },
    { name: 'Media Maratón', meters: 21097, tolerance: 500 },
    { name: 'Maratón', meters: 42195, tolerance: 1000 },
  ];

  const bestEfforts = {};

  // Map Strava effort names to standard distances and display names
  const effortNameMap = {
    '1k': { display: '1 km', meters: 1000 },
    '1 mile': { display: '1 Milla', meters: 1609 },
    '2 mile': { display: '2 Millas', meters: 3219 },
    '5k': { display: '5 km', meters: 5000 },
    '10k': { display: '10 km', meters: 10000 },
    '15k': { display: '15 km', meters: 15000 },
    '10 mile': { display: '10 Millas', meters: 16093 },
    '20k': { display: '20 km', meters: 20000 },
    'Half-Marathon': { display: 'Media Maratón', meters: 21097 },
    'Marathon': { display: 'Maratón', meters: 42195 },
  };

  // First, check if activities have best_efforts from Strava (detailed activity)
  activities.forEach(activity => {
    if (activity.best_efforts) {
      activity.best_efforts.forEach(effort => {
        const mapped = effortNameMap[effort.name];
        const displayName = mapped ? mapped.display : effort.name;
        const normalizedDistance = mapped ? mapped.meters : effort.distance;
        const key = displayName;
        if (!bestEfforts[key] || effort.moving_time < bestEfforts[key].time) {
          bestEfforts[key] = {
            name: displayName,
            distance: normalizedDistance,
            time: effort.moving_time,
            timeFormatted: formatDuration(effort.moving_time),
            date: activity.start_date_local,
            activityName: activity.name,
            activityId: activity.id,
          };
        }
      });
    }
  });

  // If no best_efforts, calculate from activity distances
  if (Object.keys(bestEfforts).length === 0) {
    const runningActivities = activities.filter(a =>
      ['Run', 'TrailRun', 'VirtualRun'].includes(a.type)
    );

    targetDistances.forEach(target => {
      // Find activities that match this distance (within tolerance)
      const matchingActivities = runningActivities.filter(a => {
        const diff = Math.abs(a.distance - target.meters);
        return diff <= target.tolerance;
      });

      if (matchingActivities.length > 0) {
        // Get the fastest one
        const fastest = matchingActivities.reduce((best, a) =>
          a.moving_time < best.moving_time ? a : best
        );

        bestEfforts[target.name] = {
          name: target.name,
          distance: target.meters,
          time: fastest.moving_time,
          timeFormatted: formatDuration(fastest.moving_time),
          pace: calculatePace(fastest.moving_time, fastest.distance),
          date: fastest.start_date_local,
          activityName: fastest.name,
          activityId: fastest.id,
        };
      }
    });
  }

  // Convert to array and sort by distance
  return Object.values(bestEfforts).sort((a, b) => a.distance - b.distance);
};

/**
 * Get estimated race times based on a reference time
 * Uses Riegel formula: T2 = T1 * (D2/D1)^1.06
 * @param {number} referenceDistance - Distance in meters
 * @param {number} referenceTime - Time in seconds
 * @returns {Object} Estimated times for various distances
 */
export const estimateRaceTimes = (referenceDistance, referenceTime) => {
  const distances = [
    { name: '5 km', meters: 5000 },
    { name: '10 km', meters: 10000 },
    { name: 'Media Maratón', meters: 21097 },
    { name: 'Maratón', meters: 42195 },
  ];

  const estimates = {};

  distances.forEach(d => {
    // Skip if reference distance matches this target (within 5% tolerance)
    const ratio = Math.abs(d.meters - referenceDistance) / d.meters;
    if (ratio > 0.05) {
      const estimatedTime = referenceTime * Math.pow(d.meters / referenceDistance, 1.06);
      estimates[d.name] = {
        time: Math.round(estimatedTime),
        timeFormatted: formatDuration(Math.round(estimatedTime)),
        pace: calculatePace(Math.round(estimatedTime), d.meters),
      };
    }
  });

  return estimates;
};
