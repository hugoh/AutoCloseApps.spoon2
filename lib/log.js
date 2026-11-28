// @ts-check
// Copied from hs2-tools by `hs2-spoon sync`; edit it there.

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };

/** @typedef {keyof typeof LEVELS} Level */

/**
 * A leveled logger writing to the Hammerspoon console.
 * @param {string} name prefix for each message
 * @param {Level} [level] the lowest level written
 */
function createLog(name, level = "info") {
  /** @param {Level} method */
  const write = (method) => (/** @type {string} */ message) => {
    if (LEVELS[method] >= LEVELS[log.level])
      console[method](`[${name}] ${message}`);
  };
  const log = {
    level,
    debug: write("debug"),
    info: write("info"),
    warn: write("warn"),
    error: write("error"),
  };
  return log;
}

module.exports = { createLog };
