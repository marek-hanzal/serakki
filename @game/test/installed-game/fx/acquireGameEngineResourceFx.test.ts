import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import type { Game } from "~/installed-game/type/Game";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";

const createGame = ({
	packageId = "package:acquire",
	disposeWithoutSaveFx = Effect.void,
}: {
	readonly packageId?: string;
	readonly disposeWithoutSaveFx?: Game["disposeWithoutSaveFx"];
} = {}): Game =>
	createInstalledGameFixture({
		directory: {
			packageId,
			contentHash: "content:acquire",
			title: testGameDirectoryConfig.meta.title,
			version: "1.0",
			serakki: SerakkiAppVersion,
			source: "user",
		},
		disposeWithoutSaveFx,
		saveKey: {
			packageId,
		},
	}).game;

describe("acquireGameEngineResourceFx", () => {
	it.effect("preserves a mixed provisional cleanup Cause over an ownership mismatch", () =>
		Effect.gen(function* () {
			const cleanupFailure = new Error("provisional cleanup failed");
			const cleanupDefect = new Error("provisional cleanup defect");
			const cleanupCause = Cause.combine(
				Cause.fail(cleanupFailure),
				Cause.die(cleanupDefect),
			);
			const game = createGame({
				packageId: "package:wrong",
				disposeWithoutSaveFx: Effect.failCause(cleanupCause),
			});

			const exit = yield* Effect.exit(
				acquireGameEngineResourceFx({
					createGameFx: () => Effect.succeed(game),
					packageId: "package:expected",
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
			expect(Cause.isCause(preservedCause)).toBe(true);
			if (Cause.isCause(preservedCause)) {
				expect(Cause.hasDies(preservedCause)).toBe(true);
				expect(Cause.findErrorOption(preservedCause)).toEqual(Option.some(cleanupFailure));
			}
		}),
	);

	it.effect("keeps a rollback rejection's existing critical error", () =>
		Effect.gen(function* () {
			const critical = new CriticalGameLifecycleError({
				operation: "engine-ownership",
				cause: new Error("existing cleanup rejection"),
			});
			const game = createGame({
				packageId: "package:wrong",
				disposeWithoutSaveFx: Effect.fail(critical),
			});
			const exit = yield* Effect.exit(
				acquireGameEngineResourceFx({
					packageId: "package:expected",
					createGameFx: () => Effect.succeed(game),
					rememberPackageFx: () => Effect.void,
				}),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) expect(Cause.squash(exit.cause)).toBe(critical);
		}),
	);
});
