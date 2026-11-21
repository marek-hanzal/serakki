// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	clickControl,
	createGameFxMock,
	createHarness,
	loadRoute,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let fatal: unknown;
let retryFn: (() => void) | undefined;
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
// Keep the actual button callback to exercise retained retry after the control is gone.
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
			if (props["data-action"] === "retry exit") retryFn = props.onClick;
			return <original.PrimaryButton {...props} />;
		},
	};
});
const mountBootstrapFailureFn = async () => {
	fatal = undefined;
	retryFn = undefined;
	createGameFxMock.mockReturnValue(Effect.fail(new Error("Synthetic bootstrap failed")));
	const f = createHarness(`/action/load-game/${packageId}`);
	await loadRoute(f.router);
	const container = await renderRouter(f.router);
	return {
		...f,
		container,
		service: f.rendererRuntime.runSync(GameEngineResourceFx),
	};
};
beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	await act(async () => vi.advanceTimersByTimeAsync(2500));
	await tearDownGameLoadRouteTest();
});
const discardFailure = new Error("Discard refused");
const discardDefect = new Error("Discard defect");
const mixedCause = Cause.combine(
	Cause.combine(Cause.fail(discardFailure), Cause.die(discardDefect)),
	Cause.interrupt(),
);
it.each([
	{
		name: "one typed failure",
		cause: Cause.fail(discardFailure),
		fatal: false,
	},
	{
		name: "mixed failure, defect and interruption",
		cause: mixedCause,
		fatal: true,
	},
	{
		name: "pure defect",
		cause: Cause.die(discardDefect),
		fatal: true,
	},
	{
		name: "pure interruption",
		cause: Cause.interrupt(),
		fatal: true,
	},
])("preserves fault-injected $name across discard execution and Retry exit", async (scenario) => {
	const f = await mountBootstrapFailureFn();
	// Fault injection targets the public operation; real discard admission/commit has its own owning suite.
	const discarded = vi
		.spyOn(f.service, "discardFailedFx")
		.mockReturnValue(Effect.failCause(scenario.cause));
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	await clickControl(f.container, "Exit to Main Menu");
	const error = f.router.state.matches.at(-1)?.error;
	if (scenario.fatal) {
		expect(Cause.isCause(error)).toBe(true);
		const execution = executing.mock.results[0];
		if (!execution || execution.type !== "return")
			throw new Error("Missing discard execution.");
		const exit = await execution.value;
		if (!Exit.isFailure(exit)) throw new Error("Injected discard must fail.");
		expect(error).toBe(exit.cause);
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
		expect(fatal).toBe(error);
		expect(f.container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
		expect(f.container.querySelector('[data-action="retry exit"]')).toBeNull();
	} else {
		expect(error).toBe(discardFailure);
		expect(f.container.querySelector('[data-ui="RootFatalErrorPage"]')).toBeNull();
		expect(f.container.querySelector('[data-action="retry exit"]')).not.toBeNull();
	}
	expect(discarded).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			packageId,
		}),
	);
	expect(clearSaveMock).not.toHaveBeenCalled();
});
it("retires Retry exit after a fault-injected fatal discard instead of admitting another attempt", async () => {
	const f = await mountBootstrapFailureFn();
	const discarded = vi
		.spyOn(f.service, "discardFailedFx")
		.mockReturnValueOnce(Effect.fail(discardFailure))
		.mockReturnValue(Effect.failCause(mixedCause));
	await clickControl(f.container, "Exit to Main Menu");
	const oldRetryFn = retryFn;
	if (!oldRetryFn) throw new Error("Expected Retry for the ordinary discard failure.");
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	await act(async () => {
		oldRetryFn();
		oldRetryFn();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
	});
	expect(Cause.isCause(fatal)).toBe(true);
	const execution = executing.mock.results[0];
	if (!execution || execution.type !== "return")
		throw new Error("Missing retried discard execution.");
	const exit = await execution.value;
	if (!Exit.isFailure(exit)) throw new Error("Injected Retry must fail.");
	expect(fatal).toBe(exit.cause);
	expect(f.container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
	expect(f.container.querySelector('[data-action="retry exit"]')).toBeNull();
	await act(async () => oldRetryFn());
	expect(discarded).toHaveBeenCalledTimes(2);
	expect(discarded).toHaveBeenNthCalledWith(
		2,
		expect.objectContaining({
			packageId,
		}),
	);
	expect(clearSaveMock).not.toHaveBeenCalled();
});
