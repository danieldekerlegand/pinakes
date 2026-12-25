import config from "./playwright.config";

/** The app's own browser setup, taking pictures instead of running the tests. */
export default { ...config, testDir: "../e2e/screens", testIgnore: [], timeout: 180_000, retries: 0, reporter: "list" as const };
