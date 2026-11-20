import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { routeTree } from "~studio/routeTree.gen";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";

const clientOnlyFn = vi.hoisted(() =>
	vi.fn(() => {
		throw new Error("Client-only code was invoked during a Studio document request.");
	}),
);
// Start compiles client-only callbacks to throwing server stubs; its uncompiled identity hides this boundary.
vi.mock("@tanstack/react-start", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-start")>()),
	createClientOnlyFn: () => clientOnlyFn,
}));

it("keeps Studio enter, stay and leave on the renderer side during server document routing", async () => {
	const runFn = vi.fn(() => {
		throw new Error("A Studio document request borrowed renderer ownership.");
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
			"/studio/retired-project/items/list",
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
		expect(router.state.matches.at(-1)?.routeId).toBe("/_app/studio/$projectId/items/list");
		await router.load();
		history.push("/main-menu");
		await router.load();
		expect(router.state.location.pathname).toBe("/main-menu");
		expect(clientOnlyFn).not.toHaveBeenCalled();
		expect(runFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(context.documentRetirementFx);
		vi.restoreAllMocks();
	}
});
