import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { routeTree } from "~/_route";
import {
	createTestRendererRuntime,
	UnavailableEditorProjectRepository,
} from "~test/support/createTestRendererRuntime";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createGame } from "~test/router/GameLoadRouteLifecycle.test/fixture";

vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: {
		SERAKKI_MODE: "mini",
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

it("admits the Mini catalog while rejecting deep Editor entry without authoring access", async () => {
	const authoringAccess = vi.fn(() => {
		throw new Error("Mini accessed authoring.");
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				statusFn: authoringAccess,
			},
		},
	});
	const runtime = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unexpected game acquisition."),
		editorProjectRepository: {
			...UnavailableEditorProjectRepository,
			listProjectsFx: Effect.sync(authoringAccess),
			readProjectFx: () => Effect.sync(authoringAccess),
		},
	});
	runtimes.push(runtime);
	for (const path of [
		"/desktop/studio",
		"/desktop/studio/project-a/editor/items/list",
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
		expect(router.state.location.pathname).toBe(
			path === "/desktop/games" ? "/desktop/games" : "/desktop/main-menu",
		);
		expect(router.state.matches.at(-1)?.status).toBe("success");
	}
	expect(authoringAccess).not.toHaveBeenCalled();
});

it("keeps a provisional Play lease intact when Mini rejects Editor entry", async () => {
	const discard = vi.fn();
	const game = createGame({
		disposeWithoutSaveFx: Effect.sync(discard),
	});
	const runtime = createTestRendererRuntime({
		createResourceFx: () => createGameEngineResourceFx(game),
	});
	runtimes.push(runtime);
	const scope = Effect.runSync(Scope.make());
	try {
		const lease = await runtime.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.acquireLeaseFx({
						packageId: game.directory.packageId,
					}),
				),
				Effect.provideService(Scope.Scope, scope),
			),
		);
		const router = createRouter({
			routeTree,
			isServer: false,
			context: createTestRootContextFn({
				rendererRuntime: runtime.rendererRuntime,
			}),
			history: createMemoryHistory({
				initialEntries: [
					"/desktop/studio",
				],
			}),
		});
		await router.load();
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(discard).not.toHaveBeenCalled();
		await expect(
			runtime.rendererRuntime.runPromise(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.adoptLeaseFx(lease))),
			),
		).resolves.toBe(lease.resource);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
