# AutoCloseApps

A [Hammerspoon 2](https://github.com/Hammerspoon/Hammerspoon2) Spoon that quits applications after they have
been idle with no open windows. The Hammerspoon 1 version is
[AutoCloseApps.spoon](https://github.com/hugoh/AutoCloseApps.spoon).

## Install

Add this to your Hammerspoon 2 config:

```js
hs.spoons.use("AutoCloseApps", {
  source:
    "https://github.com/hugoh/AutoCloseApps.spoon2/releases/latest/download/AutoCloseApps.spoon2.zip",
  start: true,
});
```

The first time it runs, it downloads and installs the Spoon in the background, with a notification when it is ready.
After that it loads the installed copy.

- **Update**: run `hs.spoons.update("AutoCloseApps")` in the console, then reload your config.
- **Pin a version**: use a [release](https://github.com/hugoh/AutoCloseApps.spoon2/releases)'s own zip URL as `source`, and
  its SHA-256, shown on the release page, as `sha256`.
- **Install by hand**: download `AutoCloseApps.spoon2.zip` from the
  [latest release](https://github.com/hugoh/AutoCloseApps.spoon2/releases/latest), unzip it, and double-click
  `AutoCloseApps.spoon2`. `source` is then not needed, but `hs.spoons.update()` can't update it.

Use the release zip, not `source: "hugoh/AutoCloseApps.spoon2"`: the repository is not a ready-to-run Spoon.

## Configure

The examples below leave out `source`: add their options to the `hs.spoons.use()` call above rather than calling it twice.

```js
hs.spoons.use("AutoCloseApps", {
  config: {
    quitCheckInterval: 600, // seconds, the default
    verbose: true, // log why each app is spared or quit; off by default
  },
  fn: (autoClose) =>
    autoClose.monitor([
      { bundleID: "com.apple.Preview", idleTime: 1800 },
      { bundleID: "com.apple.Terminal" }, // idleTime defaults to 3600
      { bundleID: "com.example.backup", excludeFromIdleClose: true },
      { bundleID: "sh.cider.genten.mac", quitWhenNotPlaying: true }, // a music player
    ]),
  start: true,
});
```

Apps are named by bundle ID. Hammerspoon 2 needs Accessibility permission to see their windows; without it,
nothing is quit.

An app with no windows may still be uploading, syncing or recording. Set `excludeFromIdleClose` for such
apps, or leave them out.

### Music players

An app with `quitWhenNotPlaying` is quit once it has played no audio for its `idleTime`, even if it has
windows open. Playing is read from the app's "Playing audio" power assertion, which Electron and Chromium
apps such as Cider hold while they play, so an app that does not hold one (e.g. Music.app) is always
considered silent. Playing is sampled every `quitCheckInterval`, so very short plays can be missed. An app
in front is never quit.

## Develop

`mise run test` type-checks and tests against [hs2-mock](https://github.com/hugoh/hs2-mock). To run the
working copy: `hs.spoons.load("AutoCloseApps", { path: "~/Code/hugoh/AutoCloseApps.spoon2" })`.
