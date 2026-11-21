// @vitest-environment jsdom
import { Outlet } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import { act, createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { createCloseRouterFn } from "./bootstrapRendererControlledCloseFx.test/routerFixture";

beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

it("refuses package replacement throughout native close and publishes the exact terminal route frame", async () => {
	const f = await createCloseRouterFn();
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		// A refused open stays pending until the exit frame supersedes it.
		const replacement = f.router.navigate({
			to: "/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await replacement;
		expect(f.created).toEqual([
			"A",
		]);
		expect(f.router.state.location.pathname).toBe("/action/exit");
		expect(f.router.state.matches.at(-1)?.status).toBe("success");
		expect(f.readStateFn()._tag).toBe("Closed");
		expect(f.saved).toEqual([
			"A",
		]);
		const container = await renderRouter(f.router);
		expect(container.querySelector('[data-ui="GameExitFrame"]')).not.toBeNull();
		vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		await f.readyFn();
		await expect(
			f.rendererRuntime.runPromise(
				f.owner.openFx({
					packageId: "B",
				}),
			),
		).rejects.toThrow("closed");
	} finally {
		await f.cleanupFn();
	}
});

it("closes an open A admitted before close once despite a competing B navigation", async () => {
	const f = await createCloseRouterFn("provisional");
	const initial = f.router.navigate({
		to: "/action/load-game/$packageId",
		params: {
			packageId: "A",
		},
	});
	try {
		await Effect.runPromise(Deferred.await(f.creationStarted));
		const close = f.requestFn();
		await Promise.resolve();
		await Promise.resolve();
		const next = f.router.navigate({
			to: "/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		Effect.runSync(Deferred.succeed(f.creationGate, undefined));
		await Effect.runPromise(Deferred.await(f.idleStarted));
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await next;
		await initial;
		expect(f.created).toEqual([
			"A",
		]);
		expect(f.saved).toEqual([
			"A",
		]);
		expect(f.discarded).toEqual([]);
		expect(f.readStateFn()._tag).toBe("Closed");
		expect(f.router.state.location.pathname).toBe("/action/exit");
	} finally {
		await f.cleanupFn();
		await initial;
	}
});

it("refuses a Game acquisition arriving while a sessionless native close waits for catalog operations", async () => {
	const f = await createCloseRouterFn("empty");
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		// Close found no Game, so no exit frame supersedes this refused, held open.
		void f.router.navigate({
			to: "/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await f.readyFn();
		expect(f.created).toEqual([]);
		expect(f.readStateFn()._tag).toBe("Closed");
	} finally {
		await f.cleanupFn();
	}
});

it.each([
	"navigation",
	"presentation",
] as const)("rejects a superseded terminal %s", async (phase) => {
	const f = await createCloseRouterFn();
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		if (phase === "navigation") {
			const navigate = vi.spyOn(f.router, "navigate").mockResolvedValue(undefined);
			Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			await expect(close).rejects.toThrow("exact terminal Game route");
			navigate.mockRestore();
		} else {
			Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			await close;
			await f.router.navigate({
				to: "/settings/game",
			});
			await expect(f.readyFn()).rejects.toThrow("exact terminal Game route");
		}
		expect(f.saved).toEqual([
			"A",
		]);
	} finally {
		await f.cleanupFn();
	}
});

it("presents the exit frame when close arrives during an in-flight reset and never re-enters", async () => {
	const f = await createCloseRouterFn();
	const reset = f.router.navigate({
		to: "/game/$packageId/action/reset",
		params: {
			packageId: "A",
		},
	});
	try {
		await Effect.runPromise(Deferred.await(f.discardStarted));
		const close = f.requestFn();
		Effect.runSync(Deferred.succeed(f.discardGate, undefined));
		await Effect.runPromise(Deferred.await(f.idleStarted));
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await reset;
		expect(f.router.state.location.pathname).toBe("/action/exit");
		expect(f.router.state.matches.at(-1)?.loaderData).toEqual({
			type: "ended",
		});
		expect(f.saved).toEqual([]);
		expect(f.discarded).toEqual([
			"A",
		]);
		expect(f.created).toEqual([
			"A",
		]);
		const container = await renderRouter(f.router);
		expect(container.querySelector('[data-ui="GameExitFrame"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="ActionErrorPage"]')).toBeNull();
	} finally {
		await f.cleanupFn();
	}
});

it("keeps the Board instead of a fatal page when the final save of native close fails", async () => {
	const f = await createCloseRouterFn("active", {
		saveError: new Error("disk full"),
	});
	f.router.routesById["/_app/game/$packageId/_scene"].options.component = Outlet;
	f.router.routesById["/_app/game/$packageId/_scene/board"].options.component = () =>
		createElement("div", {
			"data-ui": "TestBoard",
		});
	try {
		const container = await renderRouter(f.router);
		expect(container.querySelector('[data-ui="TestBoard"]')).not.toBeNull();
		const close = f.requestFn();
		await act(async () => {
			await Effect.runPromise(Deferred.await(f.idleStarted));
		});
		expect(f.readStateFn()._tag).toBe("Broken");
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		expect(container.querySelector('[data-ui="TestBoard"]')).not.toBeNull();
		await act(async () => {
			Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			await close;
		});
		expect(f.router.state.location.pathname).toBe("/action/exit");
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		expect(container.querySelector('[data-ui="GameExitFrame"]')).not.toBeNull();
	} finally {
		await f.cleanupFn();
	}
});
