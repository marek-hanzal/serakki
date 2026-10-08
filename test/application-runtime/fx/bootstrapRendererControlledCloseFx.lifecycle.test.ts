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

it.each([
	false,
	true,
])("releases both subscriptions on Scope close even if one disposer throws: %s", async (throws) => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
	});
	const scope = Effect.runSync(Scope.make());
	const first = vi.fn();
	const second = vi.fn(() => {
		if (throws) throw new Error("Ready release failed");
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
					navigate: () => Promise.resolve(),
				},
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const exit = await Effect.runPromiseExit(Scope.close(scope, Exit.void));
		expect(Exit.isFailure(exit)).toBe(throws);
		expect(first).toHaveBeenCalledOnce();
		expect(second).toHaveBeenCalledOnce();
	} finally {
		await rendererRuntime.dispose();
	}
});
