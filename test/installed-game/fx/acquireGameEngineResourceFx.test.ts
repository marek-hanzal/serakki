import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";

import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import type { Game } from "~/installed-game/type/Game";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { testGameRead } from "~test/support/testGameRead";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const createGame = ({
	packageId = "package:acquire",
	disposeWithoutSaveFx = Effect.void,
}: {
	readonly packageId?: string;
	readonly disposeWithoutSaveFx?: Game["disposeWithoutSaveFx"];
} = {}): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId,
		contentHash: "content:acquire",
		title: testGameDirectoryConfig.meta.title,
		runtime: "mini" as const,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx: Effect.void,
	disposeWithoutSaveFx,
	flushSaveFx: Effect.void,
	manualSaveFx: Effect.void,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...Effect.runSync(
		makeTestGameTransitionFieldsFx(
			RuntimeSchema.parse({
				cheats: {
					enabled: false,
					everEnabled: false,
					speedUpGameplay: false,
				},
				currentSpace: 0,
				templateUidBySpace: {},
				items: [],
				jobs: [],
				jobQueue: [],
				defaultLineByOwnerItemId: {},
			}),
		),
	),
	readFn: testGameRead,
	runFn: () => Promise.reject(new Error("Not used by this test.")),
	saveKey: {
		packageId,
	},
	subscribeFn: () => () => undefined,
	subscribeEventsFn: () => () => undefined,
});

describe("acquireGameEngineResourceFx", () => {
	it.effect("composes its acquisition dependencies as Effect-native seams", () =>
		Effect.gen(function* () {
			const calls: string[] = [];
			const game = createGame();
			const resource = yield* acquireGameEngineResourceFx({
				beforeCreateFx: Effect.sync(() => {
					calls.push("before-create");
				}),
				createGameFx: (packageId) =>
					Effect.sync(() => {
						calls.push(`create:${packageId}`);
						return game;
					}),
				packageId: "package:acquire",
				rememberPackageFx: (packageId) =>
					Effect.sync(() => {
						calls.push(`remember:${packageId}`);
					}),
			});

			expect(calls).toEqual([
				"before-create",
				"create:package:acquire",
				"remember:package:acquire",
			]);
			expect(resource.game.directory).toBe(game.directory);
			yield* resource.game.disposeWithoutSaveFx;
		}),
	);

	it.effect("lets caller interruption cancel Effect-native creation before a Game exists", () =>
		Effect.gen(function* () {
			const createEntered = yield* Deferred.make<void>();
			const createInterrupted = yield* Deferred.make<void>();
			const fiber = yield* acquireGameEngineResourceFx({
				createGameFx: () =>
					Deferred.succeed(createEntered, undefined).pipe(
						Effect.andThen(Effect.never),
						Effect.onInterrupt(() =>
							Deferred.succeed(createInterrupted, undefined).pipe(Effect.asVoid),
						),
					),
				packageId: "package:acquire",
				rememberPackageFx: () => Effect.void,
			}).pipe(Effect.forkChild);
			yield* Deferred.await(createEntered);

			yield* Fiber.interrupt(fiber);
			const exit = yield* Fiber.await(fiber);
			yield* Deferred.await(createInterrupted);

			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		}),
	);

	it.effect("discards exactly once when caller interruption arrives after Game creation", () =>
		Effect.gen(function* () {
			const rememberEntered = yield* Deferred.make<void>();
			const discard = vi.fn();
			const game = createGame({
				disposeWithoutSaveFx: Effect.sync(discard),
			});
			const fiber = yield* acquireGameEngineResourceFx({
				createGameFx: () => Effect.succeed(game),
				packageId: "package:acquire",
				rememberPackageFx: () =>
					Deferred.succeed(rememberEntered, undefined).pipe(Effect.andThen(Effect.never)),
			}).pipe(Effect.forkChild);
			yield* Deferred.await(rememberEntered);

			yield* Fiber.interrupt(fiber);
			const exit = yield* Fiber.await(fiber);

			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(discard).toHaveBeenCalledOnce();
		}),
	);

	it.effect("preserves a mixed provisional cleanup Cause over an ownership mismatch", () =>
		Effect.gen(function* () {
			const cleanupFailure = new Error("provisional cleanup failed");
			const cleanupDefect = new Error("provisional cleanup defect");
			const cleanupCause = Cause.combine(
				Cause.fail(cleanupFailure),
				Cause.die(cleanupDefect),
			);
			const cleanupExits: Array<Exit.Exit<void, unknown>> = [];
			const game = createGame({
				packageId: "package:wrong",
				disposeWithoutSaveFx: Effect.failCause(cleanupCause),
			});

			const exit = yield* Effect.exit(
				acquireGameEngineResourceFx({
					createGameFx: () => Effect.succeed(game),
					packageId: "package:expected",
					recordCleanupExitFx: (cleanupExit) =>
						Effect.sync(() => {
							cleanupExits.push(cleanupExit);
						}),
					rememberPackageFx: () => Effect.die("Must not remember an invalid package."),
				}),
			);

			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isSuccess(exit)) throw new Error("Expected acquisition failure.");
			const failure = Cause.findErrorOption(exit.cause);
			expect(Option.isSome(failure)).toBe(true);
			if (Option.isNone(failure)) throw new Error("Expected typed critical failure.");
			expect(failure.value).toBeInstanceOf(CriticalGameLifecycleError);
			expect(failure.value).toMatchObject({
				operation: "engine-ownership",
			});
			if (!(failure.value instanceof CriticalGameLifecycleError))
				throw new Error("Expected critical lifecycle failure.");
			const preservedCause = failure.value.cause;
			expect(cleanupExits).toHaveLength(1);
			const cleanupSettlement = cleanupExits[0];
			expect(cleanupSettlement !== undefined && Exit.isFailure(cleanupSettlement)).toBe(true);
			if (cleanupSettlement !== undefined && Exit.isFailure(cleanupSettlement)) {
				expect(cleanupSettlement.cause.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(
					cleanupDefect,
				);
				expect(cleanupSettlement.cause.reasons.filter(Cause.isFailReason)[0]?.error).toBe(
					cleanupFailure,
				);
			}
			expect(Cause.isCause(preservedCause)).toBe(true);
			if (Cause.isCause(preservedCause)) {
				expect(Cause.hasDies(preservedCause)).toBe(true);
				expect(Cause.findErrorOption(preservedCause)).toEqual(Option.some(cleanupFailure));
			}
		}),
	);

	it.effect("records a rollback rejection without replacing its existing critical error", () =>
		Effect.gen(function* () {
			const critical = new CriticalGameLifecycleError({
				operation: "engine-ownership",
				cause: new Error("existing cleanup rejection"),
			});
			const settlements: Array<Exit.Exit<void, unknown>> = [];
			const game = createGame({
				packageId: "package:wrong",
				disposeWithoutSaveFx: Effect.fail(critical),
			});
			const exit = yield* Effect.exit(
				acquireGameEngineResourceFx({
					packageId: "package:expected",
					createGameFx: () => Effect.succeed(game),
					rememberPackageFx: () => Effect.void,
					recordCleanupExitFx: (settlement) =>
						Effect.sync(() => {
							settlements.push(settlement);
						}),
				}),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) expect(Cause.squash(exit.cause)).toBe(critical);
			expect(settlements).toHaveLength(1);
			const settlement = settlements[0];
			expect(settlement !== undefined && Exit.isFailure(settlement)).toBe(true);
			if (settlement !== undefined && Exit.isFailure(settlement))
				expect(Cause.squash(settlement.cause)).toBe(critical);
		}),
	);
});
