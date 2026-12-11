const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHs, loadSpoon } = require("hs2-mock");

const SAFARI = "com.apple.Safari";
const SLACK = "com.tinyspeck.slackmacgap";

function setup(t) {
  for (const method of ["info", "warn", "debug", "error"])
    t.mock.method(console, method, () => {});
  const { hs, ctl } = createHs();
  const spoon = loadSpoon(path.join(__dirname, ".."), hs);
  t.after(() => spoon.stop());
  return { hs, ctl, spoon };
}

test("exports no spoon.json metadata of its own and checks every 600 s", (t) => {
  const { spoon } = setup(t);
  assert.equal(spoon.name, "AutoCloseApps");
  assert.equal(spoon.quitCheckInterval, 600);
});

test("monitor, start and stop return the spoon", (t) => {
  const { spoon } = setup(t);
  assert.equal(spoon.monitor([]), spoon);
  assert.equal(spoon.start(), spoon);
  assert.equal(spoon.stop(), spoon);
});

test("monitor() rejects an entry without a bundleID", (t) => {
  const { spoon } = setup(t);
  assert.throws(
    () => spoon.monitor([{ name: "Safari", idleTime: 1 }]),
    /bundleID/,
  );
});

const cases = [
  { title: "quits an idle app with no windows", kills: true },
  { title: "spares the frontmost app", front: true, kills: false },
  {
    title: "spares an app marked excludeFromIdleClose",
    entry: { excludeFromIdleClose: true },
    kills: false,
  },
  { title: "spares an app with windows", windows: [{}], kills: false },
  {
    title: "spares an app within its idle time",
    entry: { idleTime: 7200 },
    kills: false,
  },
  {
    title: "defaults idleTime to an hour: not yet",
    entry: { idleTime: undefined },
    after: 3000,
    kills: false,
  },
  {
    title: "defaults idleTime to an hour: due",
    entry: { idleTime: undefined },
    after: 3600,
    kills: true,
  },
  {
    title: "quits nothing without Accessibility permission",
    accessibility: false,
    kills: false,
  },
];

for (const {
  title,
  entry,
  front,
  windows,
  accessibility = true,
  after = 600,
  kills,
} of cases) {
  test(title, async (t) => {
    const { ctl, spoon } = setup(t);
    ctl.addApp({ bundleID: SAFARI, allWindows: windows });
    ctl.accessibility = accessibility;
    spoon.monitor([{ bundleID: SAFARI, idleTime: 60, ...entry }]).start();
    if (front) ctl.activate(SAFARI);
    await ctl.advance(after);
    assert.deepEqual(ctl.killed, kills ? [SAFARI] : []);
  });
}

test("an app that is not running is ignored", async (t) => {
  const { ctl, spoon } = setup(t);
  spoon.monitor([{ bundleID: SAFARI, idleTime: 60 }]).start();
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, []);
});

test("activating an app restarts its idle time", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  spoon.monitor([{ bundleID: SAFARI, idleTime: 900 }]).start();
  await ctl.advance(500);
  ctl.activate(SAFARI);
  ctl.activate(SLACK);
  await ctl.advance(700);
  assert.deepEqual(ctl.killed, [], "idle for 700 s only");
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [SAFARI]);
});

test("an app is idle from when it was left, not from when it was activated", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  spoon.monitor([{ bundleID: SAFARI, idleTime: 3600 }]).start();
  ctl.activate(SAFARI);
  await ctl.advance(7200);
  ctl.activate(SLACK);
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [], "left 600 s ago");
  await ctl.advance(2400);
  assert.deepEqual(ctl.killed, [], "left 3000 s ago");
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [SAFARI], "left 3600 s ago");
});

test("an app in front when start() is called counts as in use until left", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  ctl.activate(SAFARI);
  spoon.monitor([{ bundleID: SAFARI, idleTime: 1800 }]).start();
  await ctl.advance(3600);
  ctl.activate(SLACK);
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [], "left 600 s ago");
});

test("monitor() after start() picks up new apps without resetting known ones", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  ctl.addApp({ bundleID: SLACK });
  spoon.monitor([{ bundleID: SAFARI, idleTime: 900 }]).start();
  await ctl.advance(600);
  spoon.monitor([
    { bundleID: SAFARI, idleTime: 900 },
    { bundleID: SLACK, idleTime: 900 },
  ]);
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [SAFARI]);
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [SAFARI, SLACK]);
});

test("start() twice leaves one timer and one listener", async (t) => {
  const { hs, ctl, spoon } = setup(t);
  const on = t.mock.method(hs.application, "on");
  const off = t.mock.method(hs.application, "off");
  const checks = t.mock.method(hs.permissions, "checkAccessibility");
  spoon.start().start();
  await ctl.advance(600);
  assert.equal(on.mock.callCount() - off.mock.callCount(), 1);
  assert.equal(checks.mock.callCount(), 1);
});

test("stop() ends the checks, and a later start() begins fresh", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  spoon.monitor([{ bundleID: SAFARI, idleTime: 900 }]).start();
  await ctl.advance(600);
  spoon.stop();
  await ctl.advance(3600);
  assert.deepEqual(ctl.killed, []);
  spoon.start();
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [], "idle time restarts at start()");
});

test("one app's error does not stop the others being checked", async (t) => {
  const { hs, ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  const find = hs.application.matchingBundleID;
  hs.application.matchingBundleID = (id) => {
    if (id === SLACK) throw new Error("boom");
    return find(id);
  };
  spoon
    .monitor([
      { bundleID: SLACK, idleTime: 1 },
      { bundleID: SAFARI, idleTime: 1 },
    ])
    .start();
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [SAFARI]);
});

test("logs each quit and warning under the spoon's name", async (t) => {
  const { ctl, spoon } = setup(t);
  const info = t.mock.fn();
  const warn = t.mock.fn();
  t.mock.method(console, "info", info);
  t.mock.method(console, "warn", warn);
  // loadSpoon() again so the spoon sees these console methods
  const logging = loadSpoon(path.join(__dirname, ".."), globalThis.hs);
  t.after(() => logging.stop());
  ctl.addApp({ bundleID: SAFARI });
  logging.monitor([{ bundleID: SAFARI, idleTime: 1 }]).start();
  await ctl.advance(600);
  ctl.accessibility = false;
  await ctl.advance(600);
  const lines = (fn) => fn.mock.calls.map((call) => call.arguments.join(" "));
  assert.deepEqual(lines(info), [`[AutoCloseApps] Quitting ${SAFARI}`]);
  assert.deepEqual(lines(warn), [
    "[AutoCloseApps] Accessibility permission is missing; not quitting anything",
  ]);
  assert.notEqual(logging, spoon);
});

test("a failing permission check does not end the checks", async (t) => {
  const { hs, ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: SAFARI });
  const check = hs.permissions.checkAccessibility;
  let first = true;
  hs.permissions.checkAccessibility = () => {
    if (first) {
      first = false;
      throw new Error("boom");
    }
    return check();
  };
  spoon.monitor([{ bundleID: SAFARI, idleTime: 1 }]).start();
  await ctl.advance(1200);
  assert.deepEqual(ctl.killed, [SAFARI]);
});

for (const bad of [0, -1, Number.NaN, "600"]) {
  test(`quitCheckInterval ${JSON.stringify(String(bad))} is rejected by start()`, (t) => {
    const { ctl, spoon } = setup(t);
    spoon.quitCheckInterval = bad;
    assert.throws(() => spoon.start(), /quitCheckInterval/);
    assert.equal(ctl.killed.length, 0);
  });
}

const CIDER = "sh.cider.genten.mac";
const CIDER_PID = 321;

function setupCider(t, { windows = [{}], playing = () => true, ...entry } = {}) {
  const { hs, ctl, spoon } = setup(t);
  ctl.addApp({ bundleID: CIDER, allWindows: windows });
  const find = hs.application.matchingBundleID;
  hs.application.matchingBundleID = (id) => {
    const app = find(id);
    return (
      app &&
      new Proxy(app, {
        get: (target, key) =>
          key === "pid" ? CIDER_PID : Reflect.get(target, key),
      })
    );
  };
  hs.power.currentAssertions = () =>
    playing()
      ? [
          { pid: 999, name: "Playing audio" },
          { pid: CIDER_PID, name: "Electron" },
          { pid: CIDER_PID, name: "Playing audio" },
        ]
      : [{ pid: CIDER_PID, name: "Electron" }];
  spoon
    .monitor([
      { bundleID: CIDER, idleTime: 3600, quitWhenNotPlaying: true, ...entry },
    ])
    .start();
  return { hs, ctl, spoon };
}

test("quitWhenNotPlaying quits a silent app even though it has windows", async (t) => {
  const { ctl } = setupCider(t, { playing: () => false });
  await ctl.advance(3600);
  assert.deepEqual(ctl.killed, [CIDER]);
});

test("quitWhenNotPlaying spares an app that keeps playing audio", async (t) => {
  const { ctl } = setupCider(t);
  await ctl.advance(10800);
  assert.deepEqual(ctl.killed, []);
});

test("quitWhenNotPlaying counts the idle time from when the audio stopped", async (t) => {
  let silent = false;
  const { ctl } = setupCider(t, { playing: () => !silent });
  await ctl.advance(1800);
  silent = true;
  await ctl.advance(3000);
  assert.deepEqual(ctl.killed, [], "silent for 3000 s");
  await ctl.advance(600);
  assert.deepEqual(ctl.killed, [CIDER], "silent for 3600 s");
});

test("quitWhenNotPlaying ignores audio played by another process", async (t) => {
  const { hs, ctl } = setupCider(t, { playing: () => false });
  hs.power.currentAssertions = () => [{ pid: 999, name: "Playing audio" }];
  await ctl.advance(3600);
  assert.deepEqual(ctl.killed, [CIDER]);
});

test("quitWhenNotPlaying still spares the frontmost app", async (t) => {
  const { ctl } = setupCider(t, { playing: () => false });
  ctl.activate(CIDER);
  await ctl.advance(7200);
  assert.deepEqual(ctl.killed, []);
});
