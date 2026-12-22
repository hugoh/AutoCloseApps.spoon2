// @ts-check

const { name } = require("./spoon.json");
const { createLog, every } = require("./lib/vendor/hs2-kit.js");
const DEFAULT_IDLE_SECONDS = 3600;
const PLAYING_AUDIO_ASSERTION = "Playing audio";
const { debug, info, warn } = createLog(name, {
  debug: () => AutoCloseApps.verbose,
});

/**
 * @typedef {object} AppConfig
 * @property {string} bundleID the app's bundle identifier
 * @property {number} [idleTime] seconds since it was launched or last in front before it may be quit (default: 3600)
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

/** An app launched in the background is never activated: its idle time starts here. @param {HSApplication | null} app */
function onLaunch(app) {
  touch(app?.bundleID);
}

/** The apps that hold a "Playing audio" assertion, which Chromium and Electron apps do while they play. @returns {Set<number>} their process IDs */
function pidsPlayingAudio() {
  const assertions = hs.power.currentAssertions();
  debug(
    `Power assertions: ${assertions.map(({ name, pid }) => `${name} (${pid})`).join(", ") || "none"}`,
  );
  const pids = assertions
    .filter(({ name }) => name === PLAYING_AUDIO_ASSERTION)
    .map(({ pid }) => pid);
  debug(
    `${PLAYING_AUDIO_ASSERTION} held by pids: ${pids.join(", ") || "none"}`,
  );
  return new Set(pids);
}

/** `allWindows` can miss windows on other Spaces, but the main and focused windows are always listed. @param {HSApplication} app */
function hasWindows(app) {
  return app.allWindows.length > 0 || !!app.mainWindow || !!app.focusedWindow;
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
  if (!app) {
    debug(`${bundleID} is not running`);
    return;
  }
  const isPlaying = quitWhenNotPlaying && playing.has(app.pid);
  if (isPlaying) touch(bundleID);
  const since = lastActive.get(bundleID);
  if (since === undefined) return;
  const idle = hs.timer.secondsSinceEpoch() - since;
  if (quitWhenNotPlaying) {
    debug(
      `${bundleID} (pid ${app.pid}) is ${isPlaying ? "" : "not "}playing audio; idle ${Math.round(idle)} s of ${idleTime} s`,
    );
  } else {
    debug(`${bundleID} idle ${Math.round(idle)} s of ${idleTime} s`);
  }
  if (idle < idleTime) return;
  if (excludeFromIdleClose) {
    debug(`${bundleID} is excluded from idle close; sparing it`);
    return;
  }
  if (app.isActive) {
    debug(`${bundleID} is frontmost; sparing it`);
    return;
  }
  if (!quitWhenNotPlaying && hasWindows(app)) {
    debug(`${bundleID} has windows; sparing it`);
    return;
  }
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
 * when it is not frontmost, has no windows, and has not been launched or
 * activated for its idle time.
 * @namespace AutoCloseApps
 */
const AutoCloseApps = {
  /** Seconds between idle checks, read by `start()`. */
  quitCheckInterval: 600,
  /** Log why each app is spared or quit, and which processes play audio. */
  verbose: false,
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
    hs.application.on("didLaunch", onLaunch);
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
      hs.application.off("didLaunch", onLaunch);
    }
    lastActive.clear();
    front = null;
    return AutoCloseApps;
  },
};

module.exports = AutoCloseApps;
