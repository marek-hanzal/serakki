// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Game } from "~/installed-game/type/Game";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	createGame,
	createGameFxMock,
	createHarness,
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

const createActiveHarnessFn = async (
	prepareRestoreFx: Game["prepareRestoreFx"],
	disposeWithoutSaveFx: Game["disposeWithoutSaveFx"] = Effect.void,
) => {
	fatal = undefined;
	createGameFxMock.mockReturnValue(
		Effect.succeed({
			...createGame(),
			prepareRestoreFx,
			disposeWithoutSaveFx,
		}),
	);
	const f = createHarness(`/desktop/game/${packageId}/action/load?slot=manual`);
	const usesFakeTimers = vi.isFakeTimers();
	vi.useRealTimers();
	const service = f.rendererRuntime.runSync(GameEngineResourceFx);
	try {
		const resource = await f.rendererRuntime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const lease = yield* service.acquireLeaseFx({
						packageId,
					});
					return yield* service.adoptLeaseFx(lease);
				}),
			),
		);
		return {
			...f,
			service,
			resource,
		};
	} finally {
		if (usesFakeTimers) vi.useFakeTimers();
	}
};

beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	if (vi.isFakeTimers()) await act(async () => vi.advanceTimersByTimeAsync(2500));
	await tearDownGameLoadRouteTest();
});

const invalidSave = new Error("Invalid selected save");
const validationDefect = new Error("Restore validation defect");
const mixedCause = Cause.combine(
	Cause.combine(Cause.fail(invalidSave), Cause.die(validationDefect)),
	Cause.interrupt(),
);
const defectCause = Cause.die(validationDefect);
const interruptCause = Cause.interrupt();
it.each([
	{
		name: "one typed failure",
		cause: Cause.fail(invalidSave),
		fatal: false,
	},
	{
		name: "mixed failure, defect and interruption",
		cause: mixedCause,
		fatal: true,
	},
	{
		name: "pure defect",
		cause: defectCause,
		fatal: true,
	},
	{
		name: "pure interruption",
		cause: interruptCause,
		fatal: true,
	},
])("preserves $name across the save loader and its error boundary", async (scenario) => {
	const discardFn = vi.fn();
	const f = await createActiveHarnessFn(
		() => Effect.failCause(scenario.cause),
		Effect.sync(discardFn),
	);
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
			throw new Error("Missing restore execution.");
		const exit = await execution.value;
		if (!Exit.isFailure(exit)) throw new Error("Restore must have failed.");
		expect(error).toBe(exit.cause);
		// Effect enriches reasons with trace annotations; the completed Cause still crosses intact.
		expect(exit.cause.reasons).toMatchObject(
			scenario.cause.reasons.map(({ annotations: _trace, ...reason }) => reason),
		);
	}
	const container = await renderRouter(f.router);
	if (scenario.fatal) {
		expect(fatal).toBe(error);
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
		expect(container.querySelector('[data-action="return to game"]')).toBeNull();
	} else {
		expect(error).toBe(invalidSave);
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		expect(container.querySelector('[data-action="return to game"]')).not.toBeNull();
	}
	expect(f.rendererRuntime.runSync(f.service.currentFx)).toBe(f.resource);
	expect(discardFn).not.toHaveBeenCalled();
	expect(clearSaveMock).not.toHaveBeenCalled();
});

it("settles admitted restore after departure without redirecting or replacing the successor", async () => {
	vi.useRealTimers();
	const disposeGate = Promise.withResolvers<void>();
	const disposedFn = vi.fn();
	const promotedFn = vi.fn();
	const f = await createActiveHarnessFn(
		() => Effect.succeed(Effect.sync(promotedFn)),
		Effect.sync(disposedFn).pipe(Effect.andThen(Effect.promise(() => disposeGate.promise))),
	);
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	const loading = f.router.load();
	try {
		await vi.waitFor(() => expect(disposedFn).toHaveBeenCalledOnce());
		const execution = executing.mock.results[0];
		if (!execution || execution.type !== "return") throw new Error("Missing accepted restore.");
		let settled = false;
		void execution.value.then(() => {
			settled = true;
		});
		await f.router.navigate({
			to: "/desktop/settings/game",
		});
		expect(settled).toBe(true);
		const canceled = await execution.value;
		expect(Exit.isFailure(canceled) && Cause.hasInterruptsOnly(canceled.cause)).toBe(true);
		expect(promotedFn).not.toHaveBeenCalled();
		disposeGate.resolve();
		await vi.waitFor(() => {
			expect(promotedFn).toHaveBeenCalledOnce();
			expect(f.rendererRuntime.runSync(f.service.currentFx)).toBeNull();
		});
		createGameFxMock.mockReturnValue(Effect.succeed(createGame()));
		const successor = await f.rendererRuntime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const lease = yield* f.service.acquireLeaseFx({
						packageId,
					});
					return yield* f.service.adoptLeaseFx(lease);
				}),
			),
		);
		const exit = await execution.value;
		await loading;
		expect(exit).toBe(canceled);
		expect(f.router.state.location.pathname).toBe("/desktop/settings/game");
		expect(f.rendererRuntime.runSync(f.service.currentFx)).toBe(successor);
		expect(createGameFxMock).toHaveBeenCalledTimes(2);
		expect(disposedFn).toHaveBeenCalledOnce();
		expect(promotedFn).toHaveBeenCalledOnce();
		expect(clearSaveMock).not.toHaveBeenCalled();
	} finally {
		disposeGate.resolve();
	}
});
