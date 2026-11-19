import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createCliCommandAtomFx } from "~studio/application-settings/fx/createCliCommandAtomFx";

const registries: AtomRegistry.AtomRegistry[] = [];
const requestCloseFx: Effect.Effect<void, RendererLifecycleError> = Effect.void;
const rejection = new RendererLifecycleError({
	operation: "request-close",
	cause: new Error("Command rejected"),
});
const status = {
	type: "not-installed",
} as const;
const owners = [
	"cli",
] as const;
type Owner = (typeof owners)[number];

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(RendererLifecycle, {
				requestCloseFx: Effect.suspend(() => requestCloseFx),
				waitUntilVisibleFx: Effect.succeed(0),
				subscribeSimulationPauseFx: () => Effect.void,
				subscribeSystemPauseFx: () => Effect.void,
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

const createProbeFn = (_owner: Owner, initialFx: Effect.Effect<void, RendererLifecycleError>) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	let outcomeFx = initialFx;
	let calls = 0;
	const commandFx = Effect.suspend(() => {
		calls += 1;
		return outcomeFx;
	});
	const setOutcomeFn = (nextFx: Effect.Effect<void, RendererLifecycleError>) => {
		outcomeFx = nextFx;
	};
	const countCallsFn = () => calls;
	const cliFx = () => commandFx.pipe(Effect.andThen(Effect.succeed(status)));
	const atom = Effect.runSync(
		createCliCommandAtomFx(RendererCommandRuntime, {
			readFx: cliFx,
			installFx: cliFx,
			replaceFx: cliFx,
			uninstallFx: cliFx,
		}),
	);
	registry.mount(atom);
	return {
		runFn: () => registry.set(atom, "read"),
		readFn: () => registry.get(atom),
		setOutcomeFn,
		countCallsFn,
		errorState: {
			kind: "error",
			message: rejection.message,
		},
		settledState: {
			kind: "ready",
			status,
		},
		pendingState: {
			kind: "loading",
		},
	};
};

const expectThrownCauseFn = (readFn: () => unknown, cause: Cause.Cause<RendererLifecycleError>) => {
	let thrown: unknown;
	try {
		readFn();
	} catch (error) {
		thrown = error;
	}
	expect(thrown).toBe(cause);
};

for (const owner of owners) {
	describe(`${owner} public command Cause boundary`, () => {
		it("admits retry only after one isolated typed rejection", async () => {
			const cause = Cause.fail(rejection);
			const probe = createProbeFn(owner, Effect.failCause(cause));
			probe.runFn();
			await vi.waitFor(() => expect(probe.readFn()).toEqual(probe.errorState));
			probe.setOutcomeFn(Effect.void);
			probe.runFn();
			await vi.waitFor(() => expect(probe.readFn()).toEqual(probe.settledState));
			expect(probe.countCallsFn()).toBe(2);
		});

		it.each([
			Cause.die(new Error("Command defect")),
			Cause.combine(Cause.fail(rejection), Cause.interrupt()),
		])(
			"raises the exact nonrecoverable Cause through the public Atom and refuses retry: %s",
			async (cause) => {
				const probe = createProbeFn(owner, Effect.failCause(cause));
				try {
					probe.runFn();
				} catch (error) {
					expect(error).toBe(cause);
				}
				await vi.waitFor(() => expectThrownCauseFn(probe.readFn, cause));
				probe.setOutcomeFn(Effect.void);
				probe.runFn();
				await RendererRuntime.runPromise(Effect.yieldNow);
				expect(probe.countCallsFn()).toBe(1);
				expectThrownCauseFn(probe.readFn, cause);
			},
		);

		it("keeps pure interruption behind its existing pending gate", async () => {
			const probe = createProbeFn(owner, Effect.interrupt);
			probe.runFn();
			await vi.waitFor(() => expect(probe.countCallsFn()).toBe(1));
			await RendererRuntime.runPromise(Effect.yieldNow);
			expect(probe.readFn()).toEqual(probe.pendingState);
			probe.runFn();
			expect(probe.countCallsFn()).toBe(1);
		});
	});
}
