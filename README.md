# AutoCloseApps

A [Hammerspoon 2](https://github.com/Hammerspoon/Hammerspoon2) Spoon that quits applications after they have
been idle with no open windows. The Hammerspoon 1 version is
[AutoCloseApps.spoon](https://github.com/hugoh/AutoCloseApps.spoon).

## Install

Download `AutoCloseApps.spoon2.zip` from the
[latest release](https://github.com/hugoh/AutoCloseApps.spoon2/releases/latest), unzip it, and double-click
`AutoCloseApps.spoon2`.

## Configure

```js
const autoClose = hs.spoons.load("AutoCloseApps");
autoClose.quitCheckInterval = 600; // seconds, the default
autoClose
  .monitor([
    { bundleID: "com.apple.Preview", idleTime: 1800 },
    { bundleID: "com.apple.Terminal" }, // idleTime defaults to 3600
    { bundleID: "com.example.backup", excludeFromIdleClose: true },
  ])
  .start();
```

Apps are named by bundle ID. Hammerspoon 2 needs Accessibility permission to see their windows; without it,
nothing is quit.

An app with no windows may still be uploading, syncing or recording. Set `excludeFromIdleClose` for such
apps, or leave them out.

## Develop

`mise run test` type-checks and tests against [hs2-mock](https://github.com/hugoh/hs2-mock). To run the
working copy: `hs.spoons.load("AutoCloseApps", { path: "~/Code/hugoh/AutoCloseApps.spoon2" })`.
