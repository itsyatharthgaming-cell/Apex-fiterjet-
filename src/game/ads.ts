// AdMob configuration placeholder (replaces the removed Adsterra Smartlink).
// Paste your real AdMob IDs here when packaging the app as an Android APK/AAB.
export type RewardedAdPlacement = 'replay' | 'multiplayer_start';

export const REPLAY_AD_INTERVAL = 2;

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-3531041567902231~8618092001',
  rewardedReplayUnitId: 'ca-app-pub-3531041567902231/4038526621',
  rewardedMultiplayerStartUnitId: 'ca-app-pub-3531041567902231/1951098537',
} as const;

export function hasAdMobConfig(placement: RewardedAdPlacement): boolean {
  if (!ADMOB_CONFIG.appId) return false;
  const unitId =
    placement === 'replay'
      ? ADMOB_CONFIG.rewardedReplayUnitId
      : ADMOB_CONFIG.rewardedMultiplayerStartUnitId;
  return unitId.length > 0;
}

/**
 * Placeholder hook for native AdMob Rewarded Ads (e.g. via Capacitor AdMob plugin).
 * Currently resolves immediately until real AdMob IDs and the native SDK bridge are added.
 */
export async function showRewardedAd(placement: RewardedAdPlacement): Promise<boolean> {
  if (!hasAdMobConfig(placement)) {
    return true;
  }
  return true;
}
