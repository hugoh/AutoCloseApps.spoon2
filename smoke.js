// Run in the Hammerspoon 2 console: require("~/Code/hugoh/AutoCloseApps.spoon2/smoke.js")
// Quits nothing: it only reports what the spoon would see.
const spoon = hs.spoons.load("AutoCloseApps", { path: __dirname });
console.log(`AutoCloseApps ${spoon.version} loaded`);
console.log(`Accessibility permission: ${hs.permissions.checkAccessibility()}`);
for (const app of hs.application.runningApplications()) {
  if (app.kind === "standard") {
    console.log(
      `${app.bundleID}: windows=${app.allWindows.length} active=${app.isActive}`,
    );
  }
}
spoon.monitor([{ bundleID: "com.example.not-installed", idleTime: 1 }]).start();
spoon.stop();
console.log("start() and stop() ran");
