import c from "./.pw-shots-base.config";
export default { ...c, testDir: "../e2e/screens", testIgnore: [], timeout: 180_000, workers: 4, use: {...c.use, serviceWorkers: "block", actionTimeout: 15_000} };
