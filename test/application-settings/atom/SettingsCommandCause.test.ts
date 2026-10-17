import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { createSettingsDirectoryCommandAtomFx } from "~/application-settings/fx/createSettingsDirectoryCommandAtomFx";
import { createCliCommandAtomFx } from "~/application-settings/fx/createCliCommandAtomFx";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";

const registries: AtomRegistry.AtomRegistry[] = [];
let requestCloseFx: Effect.Effect<void, RendererLifecycleError> = Effect.void;
const rejection = new RendererLifecycleError({
	operation: "request-close",
	cause: new Error("Command rejected"),
});
const status = {
	type: "not-installed",
} as const;
const owners = [
	"settings",
	"main-menu-exit",
	"directory",
	"cli",
] as const;
type Owner = (typeof owners)[number];

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(RendererLifecycle, {
				forceCloseFx: Effect.void,
				requestCloseFx: Effect.suspend(() => requestCloseFx),
				waitUntilVisibleFx: Effect.succeed(0),
				subscribeSystemPauseFx: () => Effect.void,
				subscribeCloseFailuresFx: () => Effect.void,
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

const createProbeFn = (owner: Owner, initialFx: Effect.Effect<void, RendererLifecycleError>) => {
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
	const readRunnerCausesFn = () =>
		Array.from(registry.getNodes().values()).flatMap((node) => {
			const value = node.valueOption();
			if (
				Option.isNone(value) ||
				!AsyncResult.isAsyncResult(value.value) ||
				!AsyncResult.isFailure(value.value)
			)
				return [];
			return [
				value.value.cause,
			];
		});
	if (owner === "settings") {
		registry.mount(SettingsCommandAtom);
		return {
			runFn: () =>
				registry.set(SettingsCommandAtom, {
					action: "exit",
					runFx: commandFx,
				}),
			readFn: () => registry.get(SettingsCommandAtom),
			setOutcomeFn,
			countCallsFn,
			readRunnerCausesFn,
			errorState: {
				kind: "navigation-error",
				error: rejection,
			},
			settledState: {
				kind: "idle",
			},
			pendingState: {
				kind: "pending",
				action: "exit",
			},
		};
	}
	if (owner === "main-menu-exit") {
		requestCloseFx = commandFx;
		registry.mount(MainMenuExitCommandAtom);
		return {
			runFn: () => registry.set(MainMenuExitCommandAtom, undefined),
			readFn: () => registry.get(MainMenuExitCommandAtom),
			setOutcomeFn,
			countCallsFn,
			readRunnerCausesFn,
			errorState: {
				kind: "error",
				error: rejection,
			},
			settledState: {
				kind: "requested",
			},
			pendingState: {
				kind: "pending",
			},
		};
	}
	if (owner === "directory") {
		const atom = Effect.runSync(
			createSettingsDirectoryCommandAtomFx(RendererCommandRuntime, commandFx),
		);
		registry.mount(atom);
		return {
			runFn: () => registry.set(atom, undefined),
			readFn: () => registry.get(atom),
			setOutcomeFn,
			countCallsFn,
			readRunnerCausesFn,
			errorState: {
				kind: "error",
				error: rejection,
			},
			settledState: {
				kind: "idle",
			},
			pendingState: {
				kind: "pending",
			},
		};
	}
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
		readRunnerCausesFn,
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
			expect(probe.readRunnerCausesFn()).toEqual([
				cause,
			]);
			probe.setOutcomeFn(Effect.void);
			probe.runFn();
			await vi.waitFor(() => expect(probe.readFn()).toEqual(probe.settledState));
			expect(probe.countCallsFn()).toBe(2);
		});

		it.each([
			Cause.die(new Error("Command defect")),
			Cause.combine(Cause.fail(rejection), Cause.die(new Error("Command defect"))),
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
				const runnerCauses = probe.readRunnerCausesFn();
				expect(runnerCauses).toHaveLength(1);
				expect(runnerCauses[0]).toBe(cause);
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

it("allows another native exit request after the previous request was accepted", async () => {
	const probe = createProbeFn("main-menu-exit", Effect.void);
	probe.runFn();
	await vi.waitFor(() => expect(probe.readFn()).toEqual(probe.settledState));
	probe.runFn();
	await vi.waitFor(() => expect(probe.countCallsFn()).toBe(2));
	expect(probe.readFn()).toEqual(probe.settledState);
});
