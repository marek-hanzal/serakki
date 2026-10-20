import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { gameMenuCommandAtom } from "~/game-menu/atom/gameMenuCommandAtom";
import type { Game } from "~/installed-game/type/Game";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";

const registries: AtomRegistry.AtomRegistry[] = [];
const failStop = vi.fn<Game["failStopFn"]>();

afterEach(() => {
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

const createGame = (explicitSaveFx: Effect.Effect<void, unknown> = Effect.void): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId: "package:menu",
		contentHash: "content:menu",
		title: "Menu game",
		runtime: "mini" as const,
		version: "1.0",
		serakki: "1.0",
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	saveKey: {
		packageId: "package:menu",
	},
	manualSaveFx: explicitSaveFx,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	disposeFx: Effect.void,
	disposeWithoutSaveFx: Effect.void,
	flushSaveFx: Effect.die("Lifecycle flushSaveFx must not own an explicit UI save."),
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...Effect.runSync(makeTestGameTransitionFieldsFx(testGameRuntime)),
	failStopFn: failStop,
	readFn: testGameRead,
	runFn: () => Promise.reject(new Error("Not used by this test.")),
	subscribeFn: () => () => undefined,
	subscribeEventsFn: () => () => undefined,
});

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
		const interrupted = Effect.runSync(Deferred.make<void>());
		const firstGame = createGame(
			Deferred.succeed(entered, undefined).pipe(
				Effect.andThen(Effect.never),
				Effect.onInterrupt(() => Deferred.succeed(interrupted, undefined)),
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
		await Effect.runPromise(Deferred.await(interrupted));
		expect(registry.getNodes().has(firstAtom)).toBe(false);
		expect(await runCommand(registry, secondAtom, "save")).toMatchObject(
			Exit.succeed({
				command: "save",
				exit: Exit.succeed(undefined),
			}),
		);
		expect(secondSave).toHaveBeenCalledOnce();
		expect(failStop).not.toHaveBeenCalled();
	});

	it("dates the notice from save settlement instead of command admission", async () => {
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		const game = createGame(
			Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
		);
		const registry = makeRegistry();
		vi.useFakeTimers({
			toFake: [
				"Date",
			],
		});
		try {
			vi.setSystemTime(1000);
			const settled = runCommand(registry, gameMenuCommandAtom(game), "save");
			await Effect.runPromise(Deferred.await(entered));
			vi.setSystemTime(10_000);
			await Effect.runPromise(Deferred.succeed(release, undefined));
			expect(await settled).toMatchObject(
				Exit.succeed({
					command: "save",
					exit: Exit.succeed(undefined),
					noticeExpiresAt: 14_000,
				}),
			);
		} finally {
			vi.useRealTimers();
		}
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
		expect(failStop).toHaveBeenCalledWith("ui", mixedCause);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
