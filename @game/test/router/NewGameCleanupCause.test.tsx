// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { routeTree } from "~/routeTree.gen";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createTestRootContextFn } from "~test/routing/fn/createTestRootContextFn";
import {
	createTestRendererRuntime,
	type TestRendererRuntimeProps,
} from "~test/support/createTestRendererRuntime";
import {
	createGame,
	createGameFxMock,
	loadRoute,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let fatal: unknown;
vi.mock("~/routing/ui/RootFatalErrorView", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/routing/ui/RootFatalErrorView")>();
	return {
		...original,
		RootFatalErrorView: (props: ComponentProps<typeof original.RootFatalErrorView>) => {
			fatal = props.error;
			return <original.RootFatalErrorView {...props} />;
		},
	};
});
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
const bootstrapFailure = new GameSaveBootstrapError({
	cause: new Error("Invalid current save"),
	saveKey: {
		packageId,
	},
});
const createNewGameHarnessFn = (
	clearSaveFx: NonNullable<TestRendererRuntimeProps["clearSaveFx"]>,
) => {
	fatal = undefined;
	createGameFxMock.mockReturnValue(Effect.fail(bootstrapFailure));
	const { rendererRuntime } = createTestRendererRuntime({
		clearSaveFx,
		createResourceFx: (selectedPackageId) =>
			createGameFxMock(selectedPackageId).pipe(Effect.flatMap(createGameEngineResourceFx)),
	});
	runtimes.push(rendererRuntime);
	const router = createRouter({
		routeTree,
		isServer: false,
		context: createTestRootContextFn({
			rendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				`/action/load-game/${packageId}?newGame=true`,
			],
		}),
	});
	return {
		rendererRuntime,
		router,
	};
};
beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	if (vi.isFakeTimers()) await act(async () => vi.advanceTimersByTimeAsync(2500));
	await tearDownGameLoadRouteTest();
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
});
const cleanupFailure = new Error("Cleanup refused");
const cleanupDefect = new Error("Cleanup defect");
const mixedCause = Cause.combine(
	Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect)),
	Cause.interrupt(),
);
it.each([
	{
		name: "one typed failure",
		cause: Cause.fail(cleanupFailure),
		fatal: false,
	},
	{
		name: "mixed failure, defect and interruption",
		cause: mixedCause,
		fatal: true,
	},
	{
		name: "pure defect",
		cause: Cause.die(cleanupDefect),
		fatal: true,
	},
	{
		name: "pure interruption",
		cause: Cause.interrupt(),
		fatal: true,
	},
])(
	"preserves $name from confirmed New Game cleanup through its failure boundary",
	async (scenario) => {
		const clearSaveFx = vi.fn(() => Effect.failCause(scenario.cause));
		const f = createNewGameHarnessFn(clearSaveFx);
		const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
		const loading = f.router.load();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
		await loading;
		const error = f.router.state.matches.at(-1)?.error;
		if (scenario.fatal) {
			expect(Cause.isCause(error)).toBe(true);
			const execution = executing.mock.results[0];
			if (!execution || execution.type !== "return")
				throw new Error("Missing confirmed cleanup execution.");
			const exit = await execution.value;
			if (!Exit.isFailure(exit)) throw new Error("Cleanup must fail.");
			expect(error).toBe(exit.cause);
			// The recovery owner may add tracing or interruption; the complete observed Cause crosses intact.
			const reasons = scenario.cause.reasons.map((reason) => {
				if (Cause.isFailReason(reason))
					return expect.objectContaining({
						_tag: "Fail",
						error: reason.error,
					});
				if (Cause.isDieReason(reason))
					return expect.objectContaining({
						_tag: "Die",
						defect: reason.defect,
					});
				return expect.objectContaining({
					_tag: "Interrupt",
					fiberId: reason.fiberId,
				});
			});
			expect(exit.cause.reasons).toEqual(expect.arrayContaining(reasons));
		} else expect(error).toBe(cleanupFailure);
		const container = await renderRouter(f.router);
		if (scenario.fatal) {
			expect(fatal).toBe(error);
			expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
			expect(container.querySelector('[data-action="exit to main menu"]')).toBeNull();
			expect(
				container.querySelector('[data-action="clear failed save and exit"]'),
			).toBeNull();
		} else {
			expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
			expect(container.querySelector('[data-action="exit to main menu"]')).not.toBeNull();
		}
		expect(clearSaveFx).toHaveBeenCalledExactlyOnceWith(bootstrapFailure.saveKey);
		// New Game clears the save before creation, so the damaged save is never read.
		expect(createGameFxMock).not.toHaveBeenCalled();
	},
);
it("does not authorize discard or save cleanup for a mixed ordinary bootstrap Cause", async () => {
	const clearSaveFx = vi.fn(() => Effect.void);
	const f = createNewGameHarnessFn(clearSaveFx);
	createGameFxMock.mockReturnValue(Effect.failCause(mixedCause));
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	await loadRoute(f.router);
	const execution = executing.mock.results[0];
	if (!execution || execution.type !== "return") throw new Error("Missing bootstrap execution.");
	const exit = await execution.value;
	if (!Exit.isFailure(exit)) throw new Error("Bootstrap must fail.");
	const container = await renderRouter(f.router);
	expect(fatal).toBe(exit.cause);
	expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
	expect(container.querySelector('[data-action="exit to main menu"]')).toBeNull();
	expect(container.querySelector('[data-action="clear failed save and exit"]')).toBeNull();
	// Only New Game's own consented clear ran; the failed bootstrap authorizes no further cleanup.
	expect(clearSaveFx).toHaveBeenCalledOnce();
});
it("settles accepted New Game cleanup after departure without redirecting or replacing its successor", async () => {
	vi.useRealTimers();
	const gate = Promise.withResolvers<void>();
	const interruptedFn = vi.fn();
	const clearSaveFx = vi.fn(() =>
		Effect.promise(() => gate.promise).pipe(
			Effect.onInterrupt(() => Effect.sync(interruptedFn)),
		),
	);
	const f = createNewGameHarnessFn(clearSaveFx);
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	const loading = f.router.load();
	try {
		await vi.waitFor(() => expect(clearSaveFx).toHaveBeenCalledOnce());
		const execution = executing.mock.results[0];
		if (!execution || execution.type !== "return")
			throw new Error("Missing accepted New Game execution.");
		await f.router.navigate({
			to: "/settings/game",
		});
		expect(interruptedFn).not.toHaveBeenCalled();
		const successor = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(successor));
		gate.resolve();
		const service = f.rendererRuntime.runSync(GameEngineResourceFx);
		const reopened = await f.rendererRuntime.runPromise(
			service.openFx({
				packageId,
			}),
		);
		await execution.value;
		await loading;
		expect(reopened.game.diagnosticSessionId).toBe(successor.diagnosticSessionId);
		expect(f.router.state.location.pathname).toBe("/settings/game");
		expect(f.rendererRuntime.runSync(service.currentFx)).toEqual({
			_tag: "Active",
			resource: reopened,
		});
		expect(clearSaveFx).toHaveBeenCalledExactlyOnceWith(bootstrapFailure.saveKey);
		expect(createGameFxMock).toHaveBeenCalledOnce();
		expect(interruptedFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
	}
});
