// @vitest-environment jsdom
import { createMemoryHistory, createRouter, type AnyRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { routeTree } from "~/routeTree.gen";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import {
	createTestRendererRuntime,
	type TestRendererRuntimeProps,
} from "~test/support/createTestRendererRuntime";
import {
	clickControl,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let fatal: unknown;
let retryFn: (() => void) | undefined;
vi.mock("~/application-shell/ui/RootFatalErrorView", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/application-shell/ui/RootFatalErrorView")>();
	return {
		...original,
		RootFatalErrorView: (props: ComponentProps<typeof original.RootFatalErrorView>) => {
			fatal = props.error;
			return <original.RootFatalErrorView {...props} />;
		},
	};
});
vi.mock("~/primitive/ui/PrimaryButton", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/primitive/ui/PrimaryButton")>();
	return {
		...original,
		PrimaryButton: (
			props: Omit<ComponentProps<typeof original.PrimaryButton>, "onClick"> & {
				readonly "data-action"?: string;
				readonly onClick?: () => void;
			},
		) => {
			if (props["data-action"] === "retry cleanup") retryFn = props.onClick;
			return <original.PrimaryButton {...props} />;
		},
	};
});

const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
const bootstrapFailure = new GameSaveBootstrapError({
	cause: new Error("Invalid saved game"),
	saveKey: {
		packageId,
	},
});
const createRecoveryHarnessFn = async (
	clearSaveFx: NonNullable<TestRendererRuntimeProps["clearSaveFx"]>,
	failure: GameSaveBootstrapError | CriticalGameLifecycleError = bootstrapFailure,
) => {
	fatal = undefined;
	retryFn = undefined;
	const { rendererRuntime } = createTestRendererRuntime({
		clearSaveFx,
		createResourceFx: () => Effect.fail(failure),
	});
	runtimes.push(rendererRuntime);
	const usesFakeTimers = vi.isFakeTimers();
	vi.useRealTimers();
	try {
		const failed = await rendererRuntime.runPromiseExit(
			Effect.scoped(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.acquireLeaseFx({
							packageId,
						}),
					),
				),
			),
		);
		if (!Exit.isFailure(failed)) throw new Error("Bootstrap must fail before cleanup.");
		expect(readExactCauseFailureFn(failed.cause)).toEqual(Option.some(failure));
	} finally {
		if (usesFakeTimers) vi.useFakeTimers();
	}
	const router = createRouter({
		routeTree,
		isServer: false,
		context: createTestRootContextFn({
			rendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				`/action/recover-game-save?packageId=${packageId}`,
			],
		}),
	});
	return {
		rendererRuntime,
		router,
	};
};
const loadRecoveryFn = async (router: AnyRouter) => {
	const loading = router.load();
	await vi.advanceTimersByTimeAsync(0);
	await vi.advanceTimersByTimeAsync(2500);
	await loading;
};

beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	await act(async () => vi.advanceTimersByTimeAsync(2500));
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
])("preserves $name through the recovery loader and Retry boundary", async (scenario) => {
	const clearSaveFx = vi.fn(() => Effect.failCause(scenario.cause));
	const f = await createRecoveryHarnessFn(clearSaveFx);
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	await loadRecoveryFn(f.router);
	const error = f.router.state.matches.at(-1)?.error;
	if (scenario.fatal) {
		expect(Cause.isCause(error)).toBe(true);
		const execution = executing.mock.results[0];
		if (!execution || execution.type !== "return")
			throw new Error("Missing cleanup execution.");
		const exit = await execution.value;
		if (!Exit.isFailure(exit)) throw new Error("Cleanup must fail.");
		expect(error).toBe(exit.cause);
		// Recovery may add interruption/tracing; all original reasons and the completed Cause survive.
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
		expect(container.querySelector('[data-action="retry cleanup"]')).toBeNull();
	} else {
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		expect(container.querySelector('[data-action="retry cleanup"]')).not.toBeNull();
	}
	expect(clearSaveFx).toHaveBeenCalledExactlyOnceWith(bootstrapFailure.saveKey);
});

it("retires Retry when its next cleanup settles with a complete fatal Cause", async () => {
	const clearSaveFx = vi
		.fn()
		.mockReturnValueOnce(Effect.fail(cleanupFailure))
		.mockReturnValue(Effect.failCause(mixedCause));
	const f = await createRecoveryHarnessFn(clearSaveFx);
	await loadRecoveryFn(f.router);
	const container = await renderRouter(f.router);
	const oldRetryFn = retryFn;
	if (!oldRetryFn) throw new Error("Expected Retry for the ordinary cleanup failure.");
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	await clickControl(container, "Retry cleanup");
	expect(Cause.isCause(fatal)).toBe(true);
	const execution = executing.mock.results[0];
	if (!execution || execution.type !== "return")
		throw new Error("Missing retried cleanup execution.");
	const exit = await execution.value;
	if (!Exit.isFailure(exit)) throw new Error("Retried cleanup must fail.");
	expect(fatal).toBe(exit.cause);
	expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
	expect(container.querySelector('[data-action="retry cleanup"]')).toBeNull();
	await act(async () => oldRetryFn());
	expect(clearSaveFx).toHaveBeenCalledTimes(2);
	expect(clearSaveFx).toHaveBeenNthCalledWith(2, bootstrapFailure.saveKey);
});

it("preserves the canonical critical ownership error instead of offering cleanup Retry", async () => {
	const critical = new CriticalGameLifecycleError({
		operation: "engine-ownership",
		cause: new Error("Bootstrap ownership failed"),
	});
	const clearSaveFx = vi.fn(() => Effect.void);
	const f = await createRecoveryHarnessFn(clearSaveFx, critical);
	await loadRecoveryFn(f.router);
	expect(f.router.state.matches.at(-1)?.error).toBe(critical);
	const container = await renderRouter(f.router);
	expect(fatal).toBe(critical);
	expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
	expect(container.querySelector('[data-action="retry cleanup"]')).toBeNull();
	expect(clearSaveFx).not.toHaveBeenCalled();
});
