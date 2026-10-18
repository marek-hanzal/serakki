import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { routeTree } from "~/_route";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";

const clientOnlyFn = vi.hoisted(() =>
	vi.fn(() => {
		throw new Error("Client-only code was invoked during an Editor document request.");
	}),
);
// Start compiles client-only callbacks to throwing server stubs; its uncompiled identity hides this boundary.
vi.mock("@tanstack/react-start", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-start")>()),
	createClientOnlyFn: () => clientOnlyFn,
}));

it("keeps Editor enter, stay and leave on the renderer side during server document routing", async () => {
	const runFn = vi.fn(() => {
		throw new Error("An Editor document request borrowed renderer ownership.");
	});
	const context = createTestRootContextFn({
		rendererRuntime: {
			runSync: runFn,
			runPromise: runFn,
			runPromiseExit: runFn,
		},
	});
	const history = createMemoryHistory({
		initialEntries: [
			"/desktop/studio/retired-project/editor/items/list",
		],
	});
	const router = createRouter({
		routeTree,
		context,
		history,
		isServer: true,
	});
	try {
		await router.load();
		expect(router.state.matches.at(-1)?.routeId).toBe(
			"/desktop/studio/$projectId/editor/items/list",
		);
		await router.load();
		history.push("/desktop/main-menu");
		await router.load();
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(clientOnlyFn).not.toHaveBeenCalled();
		expect(runFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(context.documentRetirementFx);
		vi.restoreAllMocks();
	}
});
