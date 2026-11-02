import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect, Exit, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { gameMenuCommandAtom } from "~/game-menu/atom/gameMenuCommandAtom";
import type { Game } from "~/installed-game/type/Game";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";

const registries: AtomRegistry.AtomRegistry[] = [];
const releases: Deferred.Deferred<void>[] = [];
const failStop = vi.fn<Game["failStopFn"]>();

afterEach(() => {
	for (const release of releases.splice(0)) Effect.runSync(Deferred.succeed(release, undefined));
	for (const registry of registries.splice(0)) registry.dispose();
	failStop.mockReset();
	vi.restoreAllMocks();
	Reflect.deleteProperty(globalThis, "window");
});

const makeRegistry = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const createGame = (explicitSaveFx: Effect.Effect<void, unknown> = Effect.void): Game =>
	createInstalledGameFixture({
		manualSaveFx: explicitSaveFx,
		flushSaveFx: Effect.die("Lifecycle flushSaveFx must not own an explicit UI save."),
		failStopFn: failStop,
	}).game;

const runCommand = <Value, Error, Input>(
	registry: AtomRegistry.AtomRegistry,
	atom: Atom.AtomResultFn<Input, Value, Error>,
	input: Input,
) => {
	registry.set(atom, input);
	return Effect.runPromiseExit(
		AtomRegistry.getResult(registry, atom, {
			suspendOnWaiting: true,
		}),
	);
};

describe("game menu command atoms", () => {
	it("replaces one Game command owner without leaking its save into the next Game", async () => {
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		const settled = Effect.runSync(Deferred.make<void>());
		const interruptedFn = vi.fn();
		releases.push(release);
		const firstGame = createGame(
			Deferred.succeed(entered, undefined).pipe(
				Effect.andThen(Deferred.await(release)),
				Effect.tap(() => Deferred.succeed(settled, undefined)),
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
		);
		const secondSave = vi.fn();
		const secondGame = createGame(Effect.sync(secondSave));
		const registry = makeRegistry();
		const firstAtom = gameMenuCommandAtom(firstGame);
		const unmountFirst = registry.mount(firstAtom);
		registry.set(firstAtom, "save");
		await Effect.runPromise(Deferred.await(entered));

		const secondAtom = gameMenuCommandAtom(secondGame);
		registry.mount(secondAtom);
		unmountFirst();
		await vi.waitFor(() => expect(registry.getNodes().has(firstAtom)).toBe(false));
		expect(interruptedFn).not.toHaveBeenCalled();
		expect(await runCommand(registry, secondAtom, "save")).toMatchObject(
			Exit.succeed({
				command: "save",
				exit: Exit.succeed(undefined),
			}),
		);
		Effect.runSync(Deferred.succeed(release, undefined));
		await Effect.runPromise(Deferred.await(settled));
		expect(interruptedFn).not.toHaveBeenCalled();
		expect(secondSave).toHaveBeenCalledOnce();
		expect(failStop).not.toHaveBeenCalled();
	});

	it("keeps a sole typed save failure as the Game Menu's expected command result", async () => {
		const failure = {
			_tag: "ExplicitSaveFailure",
		} as const;
		const registry = makeRegistry();

		const exit = await runCommand(
			registry,
			gameMenuCommandAtom(createGame(Effect.fail(failure))),
			"save",
		);

		expect(Exit.isSuccess(exit)).toBe(true);
		if (Exit.isFailure(exit)) throw new Error("Expected a settled Game Menu result.");
		expect(exit.value.command).toBe("save");
		expect(exit.value.exit).toEqual(Exit.fail(failure));
		expect(failStop).not.toHaveBeenCalled();
	});

	it("propagates pure save interruption without fail-stopping the Game", async () => {
		const registry = makeRegistry();

		const exit = await runCommand(
			registry,
			gameMenuCommandAtom(createGame(Effect.interrupt)),
			"save",
		);

		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected save interruption.");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(failStop).not.toHaveBeenCalled();
	});

	it("propagates a mixed save Cause instead of projecting its typed failure", async () => {
		const mixedCause = Cause.combine(
			Cause.fail({
				_tag: "ExplicitSaveFailure",
			} as const),
			Cause.die(new Error("Explicit save defect")),
		);
		const registry = makeRegistry();

		const exit = await runCommand(
			registry,
			gameMenuCommandAtom(createGame(Effect.failCause(mixedCause))),
			"save",
		);

		expect(exit).toEqual(Exit.failCause(mixedCause));
		expect(failStop).toHaveBeenCalledOnce();
		expect(failStop).toHaveBeenCalledWith("presentation", mixedCause);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
