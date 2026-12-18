import { useState, useEffect } from 'react';
import {
  fetchStravaActivityDetail,
  formatStravaActivity,
  getStravaConnection,
} from '../services/stravaService';
import { getActivitiesRPE, saveActivityRPE } from '../services/rpeService';
import { getCachedActivities, getCachedActivityByStravaId } from '../services/stravaCacheService';
import { incrementalSync } from '../services/stravaSyncService';

const sortAndFormat = (activities) =>
  [...activities]
    .sort((a, b) => new Date(b.start_date) - new Date(a.start_date))
    .map(formatStravaActivity);

export default function useStravaActivities(profileId) {
  const [stravaConnected, setStravaConnected] = useState(false);
  const [stravaActivities, setStravaActivities] = useState([]);
  const [loadingStrava, setLoadingStrava] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [visibleActivities, setVisibleActivities] = useState(5);
  const [activitiesRPE, setActivitiesRPE] = useState({});
  const [editRpeActivity, setEditRpeActivity] = useState(null);

  useEffect(() => {
    const checkStrava = async () => {
      if (!profileId) return;
      const { connected } = await getStravaConnection(profileId);
      setStravaConnected(connected);
      if (!connected) return;

      setLoadingStrava(true);
      try {
        const showCached = async () => {
          const sorted = sortAndFormat(await getCachedActivities(profileId, { limit: 50 }));
          setStravaActivities(sorted);
          const { data: rpeMap } = await getActivitiesRPE(profileId, sorted.map((a) => String(a.id)));
          setActivitiesRPE(rpeMap || {});
          return sorted.length;
        };

        const cachedCount = await showCached();
        if (cachedCount > 0) setLoadingStrava(false);

        const { newCount } = await incrementalSync(profileId);
        if (newCount > 0 || cachedCount === 0) await showCached();
      } catch (err) {
        console.error('Error loading Strava activities:', err);
      }
      setLoadingStrava(false);
    };
    checkStrava();
  }, [profileId]);

  const loadActivityDetail = async (activity) => {
    setSelectedActivity({ ...activity, loading: true });
    try {
      const { error: detailError } = await fetchStravaActivityDetail(activity.internal_id);
      if (detailError) throw new Error(detailError.code);
      const fresh = await getCachedActivityByStravaId(profileId, activity.id);
      setSelectedActivity({
        ...activity,
        ...(fresh ? formatStravaActivity(fresh) : {}),
        loading: false,
        laps: [],
        splits_metric: [],
        segment_efforts: [],
        calories: fresh?.calories ?? activity.calories,
        polyline: fresh?.polyline ?? activity.map?.summary_polyline ?? null,
      });
    } catch (err) {
      console.error('Error loading activity details:', err);
      setSelectedActivity({ ...activity, loading: false, error: true });
    }
  };

  const handleEditRPESave = async (score, notes) => {
    if (!editRpeActivity || !profileId) return;
    await saveActivityRPE(profileId, String(editRpeActivity.id), score, notes);
    setActivitiesRPE((prev) => ({ ...prev, [String(editRpeActivity.id)]: { score, notes } }));
    setEditRpeActivity(null);
  };

  const showMoreActivities = () => setVisibleActivities((v) => v + 5);

  return {
    stravaConnected,
    stravaActivities,
    loadingStrava,
    selectedActivity,
    setSelectedActivity,
    visibleActivities,
    activitiesRPE,
    editRpeActivity,
    setEditRpeActivity,
    loadActivityDetail,
    handleEditRPESave,
    showMoreActivities,
  };
}
