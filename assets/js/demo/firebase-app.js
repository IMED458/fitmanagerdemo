// Fit Manager demo — stand-in for firebase-app.js. No network, no project.
const apps = [];
export function initializeApp(options = {}, name = '[DEFAULT]') {
  const app = { name, options, automaticDataCollectionEnabled: false };
  apps.push(app);
  return app;
}
export function getApp() { return apps[0] || initializeApp(); }
export function getApps() { return apps.slice(); }
