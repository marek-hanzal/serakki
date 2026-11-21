// @vitest-environment jsdom
import { createMemoryHistory, createRouter, type AnyRouter } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { routeTree } from "~/routeTree.gen";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import {
	createTestRendererRuntime,
	type TestRendererRuntimeProps,
} from "~test/support/createTestRendererRuntime";
import {
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let fatal: unknown;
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
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
const createRecoveryHarnessFn = async (
	clearSaveFx: NonNullable<TestRendererRuntimeProps["clearSaveFx"]>,
	failure: CriticalGameLifecycleError,
) => {
	fatal = undefined;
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
