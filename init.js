// @ts-check

const { name } = require("./spoon.json");
const { createLog, every } = require("./lib/vendor/hs2-kit.js");
const DEFAULT_IDLE_SECONDS = 3600;
const PLAYING_AUDIO_ASSERTION = "Playing audio";
const { info, warn } = createLog(name);

/**
 * @typedef {object} AppConfig
 * @property {string} bundleID the app's bundle identifier
 * @property {number} [idleTime] seconds without activation before it may be quit (default: 3600)
 * @property {boolean} [excludeFromIdleClose] never quit it, e.g. for background uploads or recording
 * @property {boolean} [quitWhenNotPlaying] for a music player: it is idle while it plays no audio, whether or not it has windows
 */

/** @type {Map<string, number>} when each app was last activated, by bundle ID */
const lastActive = new Map();
/** @type {HSTimer | null} */
let timer = null;

/** @type {string | null} the app in front */
let front = null;

/** Stamps an app as in use now, if it is monitored. @param {string | null | undefined} bundleID */
function touch(bundleID) {
  if (bundleID && lastActive.has(bundleID)) {
    lastActive.set(bundleID, hs.timer.secondsSinceEpoch());
  }
}

// An app is in use for as long as it is in front, so it is stamped when it is
// left as well as when it is entered.
/** @param {HSApplication | null} app */
function onActivate(app) {
  touch(front);
  front = app?.bundleID ?? null;
  touch(front);
}

/** The apps that hold a "Playing audio" assertion, which Chromium and Electron apps do while they play. @returns {Set<number>} their process IDs */
function pidsPlayingAudio() {
  return new Set(
    hs.power
      .currentAssertions()
      .filter(({ name }) => name === PLAYING_AUDIO_ASSERTION)
      .map(({ pid }) => pid),
  );
}

/**
 * @param {AppConfig} config
 * @param {Set<number>} playing
 */
function checkApp(
  {
    bundleID,
    idleTime = DEFAULT_IDLE_SECONDS,
    excludeFromIdleClose,
    quitWhenNotPlaying,
  },
  playing,
) {
  const app = hs.application.matchingBundleID(bundleID);
  if (app && quitWhenNotPlaying && playing.has(app.pid)) touch(bundleID);
  const since = lastActive.get(bundleID);
  if (
    !app ||
    since === undefined ||
    hs.timer.secondsSinceEpoch() - since < idleTime
  )
    return;
  if (excludeFromIdleClose || app.isActive) return;
  if (!quitWhenNotPlaying && app.allWindows.length > 0) return;
  info(`Quitting ${bundleID}`);
  app.kill();
}

function checkForIdleApps() {
  // Without it every app looks windowless, and would be quit.
  if (!hs.permissions.checkAccessibility()) {
    warn("Accessibility permission is missing; not quitting anything");
    return;
  }
  const playing = AutoCloseApps.apps.some((app) => app.quitWhenNotPlaying)
    ? pidsPlayingAudio()
    : new Set();
  for (const config of AutoCloseApps.apps) {
    try {
      checkApp(config, playing);
    } catch (error) {
      warn(`Checking ${config.bundleID} failed: ${error}`);
    }
  }
}

/**
 * Quits applications that have been idle with no open windows. An app is quit only
 * when it is not frontmost, has no windows, and has not been activated for its idle time.
 * @namespace AutoCloseApps
 */
const AutoCloseApps = {
  /** Seconds between idle checks, read by `start()`. */
  quitCheckInterval: 600,
  /** @type {AppConfig[]} set with `monitor()` */
  apps: [],

  /**
   * Sets the applications to quit once idle.
   * @param {AppConfig[]} apps
   */
  monitor(apps) {
    for (const { bundleID } of apps) {
      if (!bundleID) throw new Error(`${name}: every app needs a bundleID`);
    }
    AutoCloseApps.apps = apps;
    for (const { bundleID } of apps) {
      if (!lastActive.has(bundleID))
        lastActive.set(bundleID, hs.timer.secondsSinceEpoch());
    }
    return AutoCloseApps;
  },

  /** Starts watching for activations and checking for idle apps. */
  start() {
    const interval = AutoCloseApps.quitCheckInterval;
    if (!Number.isFinite(interval) || interval <= 0)
      throw new Error(
        `${name}: quitCheckInterval must be a positive number, not ${interval}`,
      );
    AutoCloseApps.stop();
    for (const { bundleID } of AutoCloseApps.apps)
      lastActive.set(bundleID, hs.timer.secondsSinceEpoch());
    front = hs.application.frontmost()?.bundleID ?? null;
    hs.application.on("didActivate", onActivate);
    timer = every(interval, checkForIdleApps, (error) =>
      warn(`Idle check failed: ${error}`),
    );
    return AutoCloseApps;
  },

  /** Stops checking. */
  stop() {
    if (timer) {
      timer.stop();
      timer = null;
      hs.application.off("didActivate", onActivate);
    }
    lastActive.clear();
    front = null;
    return AutoCloseApps;
  },
};

module.exports = AutoCloseApps;
