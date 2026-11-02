import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { prepareGameEntryFx } from "~/game-onboarding/fx/prepareGameEntryFx";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { testGameRuntime } from "~test/support/testGameRuntime";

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
		filename: "entry.directory",
		contentHash: "a".repeat(64),
		title: config.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config,
		resources: [
			{
				uid: "hero",
				type: "image",
				url: "https://media.test/hero.avif",
			},
			{
				uid: "asset-water",
				type: "artwork",
				url: "https://media.test/water.avif",
			},
		],
		resourceAccess: {
			baseUrl: "https://media.test",
			prefix: "/entry/",
			expiresAt: 2_000_000_000,
		},
		source: "user",
		overridesBundled: false,
	};
	const state = fromRuntimeFn({
		runtime: {
			...testGameRuntime,
			entrySeen: true,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "initial",
				})]: "initial",
			},
		},
	});
	const readSaveFx = vi.fn<GameSaveStorage["readFx"]>(() =>
		Effect.succeed(
			encodeSerakkiSaveFn({
				version: "1.0",
				state,
			}),
		),
	);
	const readPreferenceFx = vi.fn<() => Effect.Effect<boolean, unknown>>(() =>
		Effect.fail(new Error("Preferences unavailable")),
	);
	const createMediaUrlFx = vi.fn((media: GameDirectoryStorage.Media) =>
		Effect.succeed(media.url),
	);
	const mutateFx = vi.fn(() => Effect.die("Entry must not mutate player storage."));
	const directoryStorage: GameDirectoryStorage = {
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
		createMediaUrlFx,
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
	expect(createMediaUrlFx).not.toHaveBeenCalled();

	readSaveFx
		.mockClear()
		.mockImplementation(() => Effect.die("Fresh intent must ignore old Current."));
	readPreferenceFx.mockReturnValue(Effect.succeed(false));
	const fresh = await Effect.runPromise(prepareFx(true));
	expect(fresh?.config.meta.introduction).toBe(config.meta.introduction);
	expect(fresh?.tutorialSeen).toBe(false);
	expect(readSaveFx).not.toHaveBeenCalled();
	expect(readPreferenceFx).toHaveBeenCalledOnce();
	expect(createMediaUrlFx).toHaveBeenCalledTimes(2);

	readSaveFx.mockReturnValue(
		Effect.succeed(
			encodeSerakkiSaveFn({
				version: "1.0",
				state: {
					...state,
					entrySeen: false,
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
				state,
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
	createMediaUrlFx.mockClear();
	const failed = await Effect.runPromiseExit(prepareFx());
	expect(Exit.isFailure(failed)).toBe(true);
	if (!Exit.isFailure(failed)) throw new Error("Mixed Current failure was swallowed.");
	expect(failed.cause.reasons).toHaveLength(2);
	const [failure, defect] = failed.cause.reasons;
	expect(failure && Cause.isFailReason(failure) ? failure.error : undefined).toBe(readFailure);
	expect(defect && Cause.isDieReason(defect) ? defect.defect : undefined).toBe(readDefect);
	expect(readPreferenceFx).not.toHaveBeenCalled();
	expect(createMediaUrlFx).not.toHaveBeenCalled();
	expect(mutateFx).not.toHaveBeenCalled();
});
