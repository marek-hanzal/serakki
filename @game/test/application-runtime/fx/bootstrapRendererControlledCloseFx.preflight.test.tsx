// @vitest-environment jsdom
import { createMemoryHistory, Outlet } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";
import {
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { createCloseRouterFn } from "./bootstrapRendererControlledCloseFx.test/routerFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

it("revokes native exit preflight when Back re-admits its live Board and rejects close", async () => {
	const f = await createCloseRouterFn();
	const resource = f.rendererRuntime.runSync(f.owner.currentFx);
	if (!resource) throw new Error("Missing active Game.");
	const desktop = f.router.routesById["/desktop"];
	const scene = f.router.routesById["/desktop/game/$packageId/_scene"];
	const board = f.router.routesById["/desktop/game/$packageId/_scene/board"];
	const original = {
		desktop: desktop.options.component,
		scene: scene.options.component,
		board: board.options.component,
	};
	desktop.options.component = Outlet;
	scene.options.component = Outlet;
	board.options.component = () => <div data-ui="NativeCloseBoard" />;
	f.router.update({
		context: f.router.options.context,
		// Returning to this package after Load produces another visit to the same Board.
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/game/A/board",
				"/desktop/game/A/board",
			],
		}),
		defaultPendingMs: Infinity,
		defaultViewTransition: {
			types: ({ fromLocation, toLocation, pathChanged }) =>
				Effect.runSync(
					resolveRouteViewTransitionTypesFx({
						fromMatches:
							fromLocation === undefined
								? undefined
								: f.router.matchRoutes(fromLocation.pathname, fromLocation.search),
						toMatches: f.router.matchRoutes(toLocation.pathname, toLocation.search),
						pathChanged,
					}),
				),
		},
	});
	await f.router.load();
	const container = await renderRouter(f.router);
	const gate = Promise.withResolvers<void>();
	const descriptors = {
		active: Object.getOwnPropertyDescriptor(document, "activeViewTransition"),
		start: Object.getOwnPropertyDescriptor(document, "startViewTransition"),
		css: Object.getOwnPropertyDescriptor(window, "CSS"),
	};
	const activeReadFn = vi.fn(() => ({
		finished: gate.promise,
	}));
	const startNativeFn = vi.fn(
		(options: StartViewTransitionOptions | ViewTransitionUpdateCallback) => {
			gate.resolve();
			const updateFn = typeof options === "function" ? options : options.update;
			const completion = Promise.resolve().then(() => updateFn?.());
			return {
				finished: completion,
				ready: completion,
				updateCallbackDone: completion,
				types: new Set<string>(),
				skipTransition: () => {},
			};
		},
	);
	Object.defineProperty(document, "activeViewTransition", {
		configurable: true,
		get: activeReadFn,
	});
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: startNativeFn,
	});
	Object.defineProperty(window, "CSS", {
		configurable: true,
		value: {
			supports: () => true,
		},
	});
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	const executing = vi.spyOn(f.rendererRuntime, "runPromise");
	const closing = f.requestFn().then(
		() => undefined,
		(error: unknown) => error,
	);
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await vi.waitFor(() => expect(activeReadFn).toHaveBeenCalled());
		expect(f.router.state.location.pathname).toBe("/desktop/game/A/action/exit");
		const execution = executing.mock.results.at(-1);
		if (!execution || execution.type !== "return") throw new Error("Missing exit execution.");
		const exitOutcome = execution.value.then(
			() => "settled",
			() => "canceled",
		);
		await act(async () => f.router.history.back());
		await vi.waitFor(() => expect(f.router.state.status).toBe("idle"));
		expect(await closing).toMatchObject({
			message: "Native close did not reach its exact terminal Game route.",
		});
		expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBe(resource);
		expect(resource.game.presentation.isRetiredFn()).toBe(false);
		expect(startNativeFn).not.toHaveBeenCalled();
		await act(async () => {
			gate.resolve();
			await exitOutcome;
		});
		expect(f.router.state.location.pathname).toBe("/desktop/game/A/board");
		expect(f.router.state.status).toBe("idle");
		expect(container.querySelector('[data-ui="NativeCloseBoard"]')).not.toBeNull();
		expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBe(resource);
		expect(resource.game.presentation.isRetiredFn()).toBe(false);
		expect(resource.getCriticalFailureFn()).toBeNull();
		expect(f.saved).toEqual([]);
		expect(f.discarded).toEqual([]);
		expect(await exitOutcome).toBe("canceled");
	} finally {
		gate.resolve();
		await closing;
		for (const [target, name, descriptor] of [
			[
				document,
				"activeViewTransition",
				descriptors.active,
			],
			[
				document,
				"startViewTransition",
				descriptors.start,
			],
			[
				window,
				"CSS",
				descriptors.css,
			],
		] as const) {
			if (descriptor) Object.defineProperty(target, name, descriptor);
			else Reflect.deleteProperty(target, name);
		}
		desktop.options.component = original.desktop;
		scene.options.component = original.scene;
		board.options.component = original.board;
		await f.cleanupFn();
	}
});
