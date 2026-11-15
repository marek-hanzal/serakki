import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { prepareGameEntryFx } from "~/game-onboarding/fx/prepareGameEntryFx";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { startFx } from "~/game-start/fx/startFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import {
	GameDirectoryTestUids,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";

it("lets acknowledged Current bypass preferences, while fresh or unacknowledged entry retains its letter", async () => {
	const packageId = testGameDirectoryConfig.meta.id;
	const config = {
		...testGameDirectoryConfig,
		meta: {
			...testGameDirectoryConfig.meta,
			introduction: "# A letter from this pack",
		},
	};
	const file: GameDirectoryStorage.InstalledFile = {
		packageId,
		resourceSessionId: "test-resource-session",
		contentHash: "a".repeat(64),
		title: config.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		config: compileGameConfigFn(config),
		resources: [
			{
				uid: GameDirectoryTestUids.hero,
				type: "image",
				url: "https://media.test/hero.avif",
			},
			{
				uid: GameDirectoryTestUids.waterArtwork,
				type: "artwork",
				url: "https://media.test/water.avif",
			},
		],
		source: "user",
		overridesBundled: false,
	};
	const session = await Effect.runPromise(
		createGameSessionFx({
			config: prepareGameConfigFn(config),
			startPaused: true,
		}),
	);
	let checkpoint;
	try {
		await Effect.runPromise(session.runFx(startFx()));
		await Effect.runPromise(session.runFx(acknowledgeGameEntryFx()));
		checkpoint = await Effect.runPromise(session.readCheckpointFx);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}

	const readSaveFx = vi.fn<GameSaveStorage["readFx"]>(() =>
		Effect.succeed(
			encodeSerakkiSaveFn({
				version: "1.0",
				checkpoint,
			}),
		),
	);
	const readPreferenceFx = vi.fn<() => Effect.Effect<boolean, unknown>>(() =>
		Effect.fail(new Error("Preferences unavailable")),
	);
	const mutateFx = vi.fn(() => Effect.die("Entry must not mutate player storage."));
	const directoryStorage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		listFx: Effect.die("Entry must not scan the catalog."),
		readFx: (id) =>
			Effect.succeed(
				id === packageId
					? [
							file,
						]
					: [],
			),
		removeFx: mutateFx,
	};
	const saveStorage: GameSaveStorage = {
		readFx: readSaveFx,
		clearFx: mutateFx,
		writeFx: mutateFx,
		restoreFx: mutateFx,
		listFx: () => Effect.die("Entry reads Current directly."),
	};
	const preferences: GameOnboardingPreferences = {
		readWriteRevisionFn: () => 0,
		acknowledgeIfUnchangedFx: () => Effect.void,
		readFx: Effect.suspend(readPreferenceFx),
		writeFx: mutateFx,
	};
	const prepareFx = (newGame = false) =>
		Effect.scoped(
			prepareGameEntryFx(packageId, newGame).pipe(
				Effect.provideService(GameDirectoryStorage, directoryStorage),
				Effect.provideService(GameSaveStorage, saveStorage),
				Effect.provideService(GameOnboardingPreferences, preferences),
			),
		);

	expect(await Effect.runPromise(prepareFx())).toBeNull();
	expect(readSaveFx).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});
	expect(readPreferenceFx).not.toHaveBeenCalled();

	readSaveFx
		.mockClear()
		.mockImplementation(() => Effect.die("Fresh intent must ignore old Current."));
	readPreferenceFx.mockReturnValue(Effect.succeed(false));
	const fresh = await Effect.runPromise(prepareFx(true));
	expect(fresh?.config.meta.introduction).toBe(config.meta.introduction);
	expect(fresh?.tutorialSeen).toBe(false);
	expect(readSaveFx).not.toHaveBeenCalled();
	expect(readPreferenceFx).toHaveBeenCalledOnce();

	readSaveFx.mockReturnValue(
		Effect.succeed(
			encodeSerakkiSaveFn({
				version: "1.0",
				checkpoint: {
					...checkpoint,
					state: {
						...checkpoint.state,
						entrySeen: false,
					},
				},
			}),
		),
	);
	readPreferenceFx.mockReturnValue(Effect.succeed(true));
	const unseen = await Effect.runPromise(prepareFx());
	expect(unseen?.config.meta.introduction).toBe(config.meta.introduction);
	expect(unseen?.tutorialSeen).toBe(true);
	expect(readSaveFx).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});

	readSaveFx.mockReturnValue(
		Effect.succeed(
			encodeSerakkiSaveFn({
				version: "2.0",
				checkpoint,
			}),
		),
	);
	const incompatible = await Effect.runPromise(prepareFx());
	expect(incompatible?.config.meta.introduction).toBe(config.meta.introduction);

	const readFailure = new Error("Current read rejected");
	const readDefect = new Error("Current storage defect");
	const mixedCause = Cause.combine(Cause.fail(readFailure), Cause.die(readDefect));
	readSaveFx.mockReturnValue(Effect.failCause(mixedCause));
	readPreferenceFx.mockClear();
	const failed = await Effect.runPromiseExit(prepareFx());
	expect(Exit.isFailure(failed)).toBe(true);
	if (!Exit.isFailure(failed)) throw new Error("Mixed Current failure was swallowed.");
	expect(failed.cause.reasons).toHaveLength(2);
	const [failure, defect] = failed.cause.reasons;
	expect(failure && Cause.isFailReason(failure) ? failure.error : undefined).toBe(readFailure);
	expect(defect && Cause.isDieReason(defect) ? defect.defect : undefined).toBe(readDefect);
	expect(readPreferenceFx).not.toHaveBeenCalled();
	expect(mutateFx).not.toHaveBeenCalled();
});
