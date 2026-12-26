import { Capacitor } from '@capacitor/core';
import { AdMob, RewardAdPluginEvents } from '@capacitor-community/admob';

export type RewardedAdPlacement = 'replay' | 'multiplayer_start';

export const REPLAY_AD_INTERVAL = 2;

export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-3531041567902231~8618092001',
  rewardedReplayUnitId: 'ca-app-pub-3531041567902231/4038526621',
  rewardedMultiplayerStartUnitId: 'ca-app-pub-3531041567902231/1951098537',
} as const;

let admobInitPromise: Promise<boolean> | null = null;
let adInFlight = false;

export function hasAdMobConfig(placement: RewardedAdPlacement): boolean {
  if (!ADMOB_CONFIG.appId) return false;
  const unitId =
    placement === 'replay'
      ? ADMOB_CONFIG.rewardedReplayUnitId
      : ADMOB_CONFIG.rewardedMultiplayerStartUnitId;
  return unitId.length > 0;
}

export async function initializeAdMob(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (!admobInitPromise) {
    admobInitPromise = AdMob.initialize({
      initializeForTesting: false,
    })
      .then(() => true)
      .catch(() => {
        admobInitPromise = null;
        return false;
      });
  }
  return admobInitPromise;
}

/**
 * Plays a real AdMob Rewarded Video Ad inside the packaged Android APK.
 * In a standard web browser (where AdMob cannot run), resolves immediately
 * so gameplay stays unblocked.
 */
export async function showRewardedAd(placement: RewardedAdPlacement): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !hasAdMobConfig(placement)) {
    return true;
  }
  if (adInFlight) return false;
  adInFlight = true;

  const adId =
    placement === 'replay'
      ? ADMOB_CONFIG.rewardedReplayUnitId
      : ADMOB_CONFIG.rewardedMultiplayerStartUnitId;

  try {
    const ready = await initializeAdMob();
    if (!ready) return true;

    let earnedReward = false;
    let settled = false;
    let resolveDone: (ok: boolean) => void = () => {};
    const donePromise = new Promise<boolean>((resolve) => {
      resolveDone = resolve;
    });

    const handles = await Promise.all([
      AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        earnedReward = true;
      }),
      AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
        if (!settled) {
          settled = true;
          resolveDone(placement === 'multiplayer_start' ? earnedReward : true);
        }
      }),
      AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
        if (!settled) {
          settled = true;
          resolveDone(true);
        }
      }),
      AdMob.addListener(RewardAdPluginEvents.FailedToLoad, () => {
        if (!settled) {
          settled = true;
          resolveDone(true);
        }
      }),
    ]);

    try {
      await AdMob.prepareRewardVideoAd({ adId });
      await AdMob.showRewardVideoAd();
      return await donePromise;
    } finally {
      await Promise.allSettled(handles.map((h) => h.remove()));
    }
  } catch {
    return true;
  } finally {
    adInFlight = false;
  }
}
