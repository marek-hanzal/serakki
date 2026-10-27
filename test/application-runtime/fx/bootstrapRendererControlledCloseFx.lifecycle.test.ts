// @vitest-environment jsdom

import { Cause, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

it("rolls back the first native close subscription immediately when the second registration throws", async () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
	});
	const scope = Effect.runSync(Scope.make());
	const removeFn = vi.fn();
	const failure = new Error("Ready subscription rejected");
	try {
		const exit = rendererRuntime.runSyncExit(
			bootstrapRendererControlledCloseFx({
				lifecycle: {
					onBeforeCloseFn: () => removeFn,
					onBeforeCloseReadyFn: () => {
						throw failure;
					},
				},
				rendererRuntime,
				router: {
					state: {
						status: "idle",
						matches: [],
					},
					navigate: () => Promise.resolve(),
				},
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) expect(Cause.hasDies(exit.cause)).toBe(true);
		expect(removeFn).toHaveBeenCalledOnce();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(removeFn).toHaveBeenCalledOnce();
	} finally {
		await rendererRuntime.dispose();
	}
});

it("releases both subscriptions on Scope close even if one disposer throws", async () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
	});
	const scope = Effect.runSync(Scope.make());
	const first = vi.fn();
	const second = vi.fn(() => {
		throw new Error("Ready release failed");
	});
	try {
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: {
					onBeforeCloseFn: () => first,
					onBeforeCloseReadyFn: () => second,
				},
				rendererRuntime,
				router: {
					state: {
						status: "idle",
						matches: [],
					},
					navigate: () => Promise.resolve(),
				},
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const exit = await Effect.runPromiseExit(Scope.close(scope, Exit.void));
		expect(Exit.isFailure(exit)).toBe(true);
		expect(first).toHaveBeenCalledOnce();
		expect(second).toHaveBeenCalledOnce();
	} finally {
		await rendererRuntime.dispose();
	}
});
