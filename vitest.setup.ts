import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom's window.scrollTo is a stub that logs "Not implemented" on every call
// (the router scrolls on navigation), which buries real test output.
// Assigned directly, not with vi.stubGlobal, so a test's
// vi.unstubAllGlobals() can't take it away. Node-environment tests have
// no window.
if (typeof window !== "undefined") {
	window.scrollTo = () => {};
}

afterEach(() => {
	cleanup();
});
