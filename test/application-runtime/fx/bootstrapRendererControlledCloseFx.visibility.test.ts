// @vitest-environment jsdom

import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";

import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
import {
	createResource,
	createLifecycle,
	frameHarness,
	runtimes,
} from "./bootstrapRendererControlledCloseFx.test/fixture";

const openCloseFn = async (saveError?: Error) => {
	const resource = await createResource("package:visibility-close", saveError);
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.succeed(resource),
	});
	runtimes.push(rendererRuntime);
	vi.useRealTimers();
	await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("package:visibility-close"));
	const lifecycle = createLifecycle();
	const state: {
		status: string;
		matches: Array<{
			routeId: string;
			status: string;
			loaderData: unknown;
		}>;
	} = {
		status: "idle",
		matches: [],
	};
	const navigate = vi.fn(async () => {
		const result = await rendererRuntime.runPromise(
			Effect.flatMap(GameEngineResourceFx, (owner) => owner.closeFx(resource)),
		);
		state.matches = [
			{
				routeId: "/desktop/game/$packageId/action/exit",
				status: "success",
				loaderData: resource,
			},
		];
		return result;
	});
	const closeScope = Effect.runSync(Scope.make());
	rendererRuntime.runSync(
		bootstrapRendererControlledCloseFx({
			lifecycle: lifecycle.lifecycle,
			requestStudioLeaveFx: Effect.succeed(true),
			rendererRuntime,
			router: {
				state,
				navigate,
			},
		}).pipe(Effect.provideService(Scope.Scope, closeScope)),
	);
	await lifecycle.readBeforeClose()();
	vi.useFakeTimers();
	const frames = frameHarness();
	const cancelFrameFn = vi.spyOn(window, "cancelAnimationFrame");
	return {
		lifecycle,
		frames,
		cancelFrameFn,
		navigate,
		removeFn: () => Effect.runPromise(Scope.close(closeScope, Exit.void)),
	};
};

it.each([
	{
		type: "finalization-failed",
		failure: new Error("disk full"),
	},
])("skips hidden painted completion after $type Game finalization", async ({ type, failure }) => {
	const { lifecycle, frames, navigate, removeFn } = await openCloseFn(failure);
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	let ready = false;
	const completion = lifecycle
		.readBeforeCloseReady()()
		.then(() => {
			ready = true;
		});
	await vi.advanceTimersByTimeAsync(0);
	expect(ready).toBe(true);
	expect(frames.requestAnimationFrame).not.toHaveBeenCalled();
	expect(navigate).toHaveBeenCalledOnce();
	await expect(navigate.mock.results[0]?.value).resolves.toMatchObject({
		type,
	});
	await completion;
	await removeFn();
	Reflect.deleteProperty(document, "startViewTransition");
	Reflect.deleteProperty(document, "activeViewTransition");
});

it.each([
	0,
	1,
])("finishes when the window becomes hidden after %i completed frames", async (completedFrames) => {
	const { lifecycle, frames, cancelFrameFn, removeFn } = await openCloseFn();
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: () => {},
	});
	Object.defineProperty(document, "activeViewTransition", {
		configurable: true,
		get: () => ({
			finished: new Promise<void>(() => {}),
		}),
	});
	const removeListenerFn = vi.spyOn(document, "removeEventListener");
	let ready = false;
	const completion = lifecycle
		.readBeforeCloseReady()()
		.then(() => {
			ready = true;
		});
	for (let index = 0; index < completedFrames; index += 1) {
		expect(frames.callbacks).toHaveLength(1);
		frames.callbacks.shift()?.(index * 16);
		await Promise.resolve();
	}
	expect(ready).toBe(false);
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	await vi.advanceTimersByTimeAsync(0);
	expect(ready).toBe(true);
	expect(cancelFrameFn).toHaveBeenCalledTimes(completedFrames === 0 ? 1 : 0);
	expect(removeListenerFn).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
	await completion;
	await removeFn();
	Reflect.deleteProperty(document, "startViewTransition");
	Reflect.deleteProperty(document, "activeViewTransition");
});
