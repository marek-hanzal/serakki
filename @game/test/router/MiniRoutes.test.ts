import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { routeTree } from "~/routeTree.gen";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: {
		mode: "mini",
	},
}));
vi.mock("~/launcher/atom/LauncherStartupAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		LauncherStartupAtom: Atom.make(
			Effect.succeed({
				defaultPackageId: null,
			}),
		),
	};
});

const runtimes: Array<ReturnType<typeof createTestRendererRuntime>> = [];
const originalApi = Object.getOwnPropertyDescriptor(window, "serakki");
afterEach(async () => {
	for (const { rendererRuntime, atomRegistry } of runtimes.splice(0)) {
		await rendererRuntime.dispose();
		atomRegistry.dispose();
	}
	if (originalApi === undefined) Reflect.deleteProperty(window, "serakki");
	else Object.defineProperty(window, "serakki", originalApi);
});

it("redirects the Mini catalog to its main menu", async () => {
	const runtime = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unexpected game acquisition."),
	});
	runtimes.push(runtime);
	for (const path of [
		"/desktop/games",
	]) {
		const router = createRouter({
			routeTree,
			isServer: false,
			context: createTestRootContextFn({
				rendererRuntime: runtime.rendererRuntime,
			}),
			history: createMemoryHistory({
				initialEntries: [
					path,
				],
			}),
		});
		await router.load();
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(router.state.matches.at(-1)?.status).toBe("success");
	}
});
