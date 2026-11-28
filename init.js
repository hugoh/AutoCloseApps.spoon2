// @ts-check

const { name } = require("./spoon.json");
const DEFAULT_IDLE_SECONDS = 3600;
const info = console.info.bind(console, `[${name}]`);
const warn = console.warn.bind(console, `[${name}]`);

/**
 * @typedef {object} AppConfig
 * @property {string} bundleID the app's bundle identifier
 * @property {number} [idleTime] seconds without activation before it may be quit (default: 3600)
 * @property {boolean} [excludeFromIdleClose] never quit it, e.g. for background uploads or recording
 */

/** @type {Map<string, number>} when each app was last activated, by bundle ID */
const lastActive = new Map();
/** @type {HSTimer | null} */
let timer = null;

/** @param {HSApplication | null} app */
function onActivate(app) {
  if (app?.bundleID && lastActive.has(app.bundleID)) {
    lastActive.set(app.bundleID, hs.timer.secondsSinceEpoch());
  }
}

/** @param {AppConfig} config */
function checkApp({
  bundleID,
  idleTime = DEFAULT_IDLE_SECONDS,
  excludeFromIdleClose,
}) {
  const app = hs.application.matchingBundleID(bundleID);
  const since = lastActive.get(bundleID);
  if (
    !app ||
    since === undefined ||
    hs.timer.secondsSinceEpoch() - since < idleTime
  )
    return;
  if (excludeFromIdleClose || app.isActive || app.allWindows.length > 0) return;
  info(`Quitting ${bundleID}`);
  app.kill();
}

function checkForIdleApps() {
  // Without it every app looks windowless, and would be quit.
  if (!hs.permissions.checkAccessibility()) {
    warn("Accessibility permission is missing; not quitting anything");
    return;
  }
  for (const config of AutoCloseApps.apps) {
    try {
      checkApp(config);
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
    AutoCloseApps.stop();
    for (const { bundleID } of AutoCloseApps.apps)
      lastActive.set(bundleID, hs.timer.secondsSinceEpoch());
    hs.application.on("didActivate", onActivate);
    timer = hs.timer.doEvery(AutoCloseApps.quitCheckInterval, checkForIdleApps);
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
    return AutoCloseApps;
  },
};

module.exports = AutoCloseApps;
