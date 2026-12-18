import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  FiCheckCircle,
  FiAlertCircle,
  FiLoader,
  FiX,
  FiRefreshCw,
  FiZap,
  FiLink,
  FiMinusCircle,
} from 'react-icons/fi';
import { useAuth } from '../../contexts/AuthContext';
import {
  startStravaConnect,
  exchangeStravaCode,
  disconnectStrava,
  getStravaConnection,
} from '../../services/stravaService';
import { getCachedActivityCount, getLastSync } from '../../services/stravaCacheService';
import { fullHistoricalSync } from '../../services/stravaSyncService';

const STRAVA_CALLBACK_KEY = 'strava_oauth_callback';

const Devices = () => {
  const { profile } = useAuth();
  const [stravaConnected, setStravaConnected] = useState(false);
  const [stravaNeedsReconnect, setStravaNeedsReconnect] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(null);
  const [syncResult, setSyncResult] = useState(null);
  const [cachedCount, setCachedCount] = useState(null);
  const [lastSyncDate, setLastSyncDate] = useState(null);

  const checkStravaConnection = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    const { connected, status } = await getStravaConnection(profile.id);
    setStravaConnected(connected);
    setStravaNeedsReconnect(status === 'expired');
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    if (stravaConnected && profile?.id) {
      getCachedActivityCount(profile.id).then(setCachedCount);
      getLastSync(profile.id).then(setLastSyncDate);
    }
  }, [stravaConnected, profile?.id]);

  const handleStravaCallback = useCallback(async (callback) => {
    setLoading(true);
    setError(null);
    const { error: callbackError } = await exchangeStravaCode(callback);
    if (callbackError) {
      const message = callbackError.isLimitError
        ? callbackError.userMessage
        : callbackError.code === 'scope_missing'
          ? 'Para mostrar tus actividades necesitamos permiso de lectura de actividades en Strava.'
          : 'Error al conectar con Strava. Inténtalo de nuevo.';
      setError(message);
      setLoading(false);
      return;
    }
    setStravaConnected(true);
    setStravaNeedsReconnect(false);
    setLoading(false);
  }, []);

  const handleConnectStrava = async () => {
    setError(null);
    const { url, error: startError } = await startStravaConnect();
    if (startError || !url) {
      setError('No se pudo iniciar la conexión con Strava. Inténtalo de nuevo.');
      return;
    }
    window.location.assign(url);
  };

  const handleDisconnectStrava = async () => {
    const { error: disconnectError } = await disconnectStrava();
    if (disconnectError) {
      setError('No se pudo desvincular Strava. Inténtalo de nuevo.');
      return;
    }
    setStravaConnected(false);
    setStravaNeedsReconnect(false);
    setCachedCount(null);
    setLastSyncDate(null);
  };

  const handleFullSync = async () => {
    if (!profile?.id) return;
    setSyncing(true);
    setSyncProgress('Iniciando sincronización...');
    setSyncResult(null);
    try {
      const { totalSynced } = await fullHistoricalSync(
        profile.id,
        ({ total }) => setSyncProgress(`Sincronizadas ${total} actividades...`)
      );
      const count = await getCachedActivityCount(profile.id);
      setCachedCount(count);
      setLastSyncDate(new Date().toISOString());
      setSyncResult(`${totalSynced} actividades procesadas correctamente.`);
    } catch (err) {
      setSyncResult(`Error: ${err?.message || 'Error de sincronización'}`);
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  // On mount: capture Strava's redirect (?code&state&scope or ?error) and keep it until the profile is ready
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const denied = params.get('error');
    if (code || denied) {
      sessionStorage.setItem(STRAVA_CALLBACK_KEY, JSON.stringify({
        code,
        state: params.get('state'),
        scope: params.get('scope'),
        denied,
      }));
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // When profile is ready: process saved code OR check existing connection
  useEffect(() => {
    if (!profile?.id) {
      return;
    }

    const saved = sessionStorage.getItem(STRAVA_CALLBACK_KEY);
    sessionStorage.removeItem(STRAVA_CALLBACK_KEY);
    let callback = null;
    try {
      callback = saved ? JSON.parse(saved) : null;
    } catch {
      callback = null;
    }
    if (callback?.code && callback.state) {
      handleStravaCallback({ code: callback.code, state: callback.state, scope: callback.scope });
    } else {
      if (callback?.denied) {
        setError('Has cancelado la conexión con Strava.');
      }
      checkStravaConnection();
    }
  }, [profile?.id, handleStravaCallback, checkStravaConnection]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <FiLoader className="w-7 h-7 animate-spin text-ath-accent mx-auto mb-3" />
          <p className="text-sm text-ath-text-muted">Cargando dispositivos...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 lg:px-8 py-6 lg:py-8 max-w-3xl">
      {/* Page Header */}
      <div className="mb-7">
        <h1 className="text-2xl font-bold text-ath-text-primary tracking-tight">
          Integraciones
        </h1>
        <p className="text-sm text-ath-text-muted mt-1">
          Conecta tus aplicaciones y dispositivos para sincronizar entrenamientos automáticamente
        </p>
      </div>

      {/* Error Banner */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-5 flex items-start gap-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl"
        >
          <FiAlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700 dark:text-red-300 flex-1">{error}</p>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 transition-colors">
            <FiX className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* Section: Activas */}
      <p className="text-xs font-semibold text-ath-text-muted uppercase tracking-widest mb-3">
        Aplicaciones
      </p>

      {/* Strava Card */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-ath-surface rounded-2xl border border-ath-border overflow-hidden mb-3"
      >
        {/* Card top row */}
        <div className="flex items-center gap-4 p-5">
          {/* Logo */}
          <div className="w-11 h-11 rounded-xl bg-[#FC4C02]/10 flex items-center justify-center flex-shrink-0">
            <img
              src="/img/integrations/strava.svg"
              alt="Strava"
              className="w-6 h-6 object-contain"
            />
          </div>

          {/* Name + description */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-ath-text-primary text-sm">Strava</span>
              {stravaConnected && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-ath-accent-surface text-ath-accent-text text-xs font-medium rounded-full border border-green-200 dark:border-green-700">
                  <FiCheckCircle className="w-3 h-3" />
                  Conectado
                </span>
              )}
            </div>
            <p className="text-xs text-ath-text-muted mt-0.5 truncate">
              {stravaNeedsReconnect
                ? 'La conexión ha caducado: desvincula y vuelve a conectar'
                : 'Solo visualización: lista y mapa de tus actividades'}
            </p>
          </div>

          {/* Action button */}
          {stravaConnected ? (
            <button
              onClick={handleDisconnectStrava}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ath-text-muted hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors border border-ath-border"
            >
              <FiMinusCircle className="w-3.5 h-3.5" />
              Desvincular
            </button>
          ) : (
            <button
              onClick={handleConnectStrava}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#FC4C02] hover:bg-[#E34402] rounded-lg transition-colors"
            >
              <FiLink className="w-3.5 h-3.5" />
              Conectar
            </button>
          )}
        </div>

        {/* Connected: stats + sync */}
        {stravaConnected && (
          <div className="border-t border-ath-border px-5 py-4 bg-slate-50/50 dark:bg-[#141414]/50">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-ath-text-secondary">
                  Actividades de los últimos 90 días (se guardan 7 días)
                </p>
                <p className="text-xs text-ath-text-muted mt-0.5">
                  {cachedCount !== null ? (
                    <><span className="font-semibold text-ath-text-primary">{cachedCount}</span> actividades en caché</>
                  ) : (
                    'Calculando...'
                  )}
                  {lastSyncDate && (
                    <span className="ml-2 text-slate-400">
                      · {new Date(lastSyncDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </p>
              </div>
              <button
                onClick={handleFullSync}
                disabled={syncing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-ath-surface border border-ath-border text-ath-text-secondary hover:bg-ath-accent hover:text-ath-on-accent hover:border-ath-accent rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {syncing ? (
                  <FiLoader className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FiRefreshCw className="w-3.5 h-3.5" />
                )}
                {syncing ? 'Sincronizando...' : 'Sincronizar todo'}
              </button>
            </div>

            {/* Progress */}
            {syncProgress && (
              <div className="mt-3 flex items-center gap-2 p-3 bg-ath-accent/5 dark:bg-ath-accent/10 rounded-lg">
                <FiLoader className="w-3.5 h-3.5 text-ath-accent animate-spin flex-shrink-0" />
                <p className="text-xs text-ath-accent-text">{syncProgress}</p>
              </div>
            )}

            {/* Result */}
            {syncResult && !syncProgress && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`mt-3 flex items-center gap-2 p-3 rounded-lg ${
                  syncResult.startsWith('Error')
                    ? 'bg-red-50 dark:bg-red-900/20'
                    : 'bg-ath-accent-surface'
                }`}
              >
                <FiCheckCircle className={`w-3.5 h-3.5 flex-shrink-0 ${syncResult.startsWith('Error') ? 'text-red-500' : 'text-ath-accent'}`} />
                <p className={`text-xs ${syncResult.startsWith('Error') ? 'text-red-700 dark:text-red-300' : 'text-ath-accent-text'}`}>
                  {syncResult}
                </p>
              </motion.div>
            )}
          </div>
        )}
      </motion.div>

      {/* Section: Próximamente */}
      <p className="text-xs font-semibold text-ath-text-muted uppercase tracking-widest mb-3 mt-7">
        Próximamente
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Garmin */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="bg-ath-surface rounded-2xl border border-ath-border p-5 opacity-60"
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center flex-shrink-0">
              <img
                src="/img/integrations/garmin.svg"
                alt="Garmin"
                className="w-5 h-5 object-contain"
                onError={(e) => { e.currentTarget.classList.add('hidden'); }}
              />
            </div>
            <div>
              <p className="text-sm font-semibold text-ath-text-primary">Garmin Connect</p>
              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">Próximamente</span>
            </div>
          </div>
          <p className="text-xs text-ath-text-muted leading-relaxed">
            Sincroniza automáticamente tus entrenamientos desde tu reloj Garmin
          </p>
        </motion.div>

        {/* COROS */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14 }}
          className="bg-ath-surface rounded-2xl border border-ath-border p-5 opacity-60"
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-ath-inset flex items-center justify-center flex-shrink-0">
              <img
                src="/img/integrations/coros.jpeg"
                alt="COROS"
                className="w-5 h-5 object-contain rounded"
                onError={(e) => { e.currentTarget.classList.add('hidden'); }}
              />
            </div>
            <div>
              <p className="text-sm font-semibold text-ath-text-primary">COROS</p>
              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">Próximamente</span>
            </div>
          </div>
          <p className="text-xs text-ath-text-muted leading-relaxed">
            Importa datos de tus entrenamientos desde tu dispositivo COROS
          </p>
        </motion.div>
      </div>

      {/* Info note */}
      <div className="mt-6 flex items-start gap-3 p-4 bg-ath-accent/5 dark:bg-ath-accent/10 rounded-xl border border-ath-accent/10 dark:border-ath-accent/20">
        <FiZap className="w-4 h-4 text-ath-accent-text flex-shrink-0 mt-0.5" />
        <p className="text-xs text-ath-text-secondary leading-relaxed">
          Las actividades de Strava solo se muestran (lista y mapa) y se borran a los 7 días. No se usan para el análisis ni la IA: conecta <span className="font-medium text-ath-text-primary">intervals.icu</span> para eso. Al desvincular Strava se borran tus datos de Strava.
        </p>
      </div>
    </div>
  );
};

export default Devices;
