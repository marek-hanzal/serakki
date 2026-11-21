import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { installTestImageBitmap } from "~test/game-directory-support/fn/installTestImageBitmap";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

export const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

export const createTestGameFx = ({
	directoryStorage,
	saveStorage,
	registry = AtomRegistry.make(),
	cheatPreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
	simpleModePreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
	onboardingPreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
		readWriteRevisionFn: () => 0,
		acknowledgeIfUnchangedFx: () => Effect.void,
	},
	...props
}: Omit<createGameFx.Props, "runRendererEffectFn"> & {
	readonly directoryStorage: GameDirectoryStorage;
	readonly saveStorage: GameSaveStorage;
	readonly registry?: AtomRegistry.AtomRegistry;
	readonly cheatPreferences?: CheatAvailabilityPreferences;
	readonly simpleModePreferences?: SimpleModePreferences;
	readonly onboardingPreferences?: GameOnboardingPreferences;
}) =>
	createGameFx({
		...props,
		runRendererEffectFn: Effect.runSync,
	})
		.pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
		)
		.pipe(
			Effect.provideService(GameDirectoryStorage, directoryStorage),
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(CheatAvailabilityPreferences, cheatPreferences),
			Effect.provideService(SimpleModePreferences, simpleModePreferences),
			Effect.provideService(GameSaveStorage, saveStorage),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(GameOnboardingPreferences, onboardingPreferences),
			Effect.provide(TestEngineImageLayer),
		);

export const createActiveGameFx = (...args: Parameters<typeof createTestGameFx>) =>
	createTestGameFx(...args).pipe(
		Effect.tap((game) =>
			requestGameWorkerFx({
				game,
				request: {
					op: "session.activate",
					payload: {},
				},
			}),
		),
	);

export const spawnWaterFn = async (game: Effect.Success<ReturnType<typeof createTestGameFx>>) => {
	await game.requestFn({
		op: "session.preferences",
		payload: {
			simpleMode: false,
			cheats: true,
		},
	});
	return game.requestFn({
		op: "cheat.spawnItem",
		payload: {
			itemUid: U.water,
		},
	});
};

export const createStorages = async (version = "1.0", introduction?: string) => {
	const releaseResourcesFx = vi.fn(() => Effect.void);
	const file: GameDirectoryStorage.InstalledFile = {
		resourceSessionId: "installation:test",
		packageId: testGameDirectoryConfig.meta.id,
		contentHash: "a".repeat(64),
		title: testGameDirectoryConfig.meta.title,
		version,
		serakki: SerakkiAppVersion,
		config: compileGameConfigFn({
			...testGameDirectoryConfig,
			meta: {
				...testGameDirectoryConfig.meta,
				introduction,
			},
		}),
		resources: [
			{
				uid: U.hero,
				type: "image",
				url: "serakki://test/hero",
			},
			{
				uid: U.waterArtwork,
				type: "artwork",
				url: "serakki://test/asset-water",
			},
		],
		source: "user",
		overridesBundled: false,
	};
	const directoryStorage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		releaseResourcesFx,
		listFx: Effect.succeed([
			file,
		]),
		readFx: (packageId) =>
			Effect.succeed(
				packageId === file.packageId
					? [
							file,
						]
					: [],
			),
		removeFx: () => Effect.void,
	};
	let saved: Uint8Array | null = null;
	let clears = 0;
	const saveStorage: GameSaveStorage = {
		listFx: () => Effect.succeed([]),
		restoreFx: (_key, bytes) =>
			Effect.sync(() => {
				saved = bytes.slice();
			}),
		readFx: () => Effect.sync(() => saved?.slice() ?? null),
		clearFx: () =>
			Effect.sync(() => {
				clears += 1;
				saved = null;
			}),
		writeFx: (_key, bytes) =>
			Effect.sync(() => {
				saved = bytes.slice();
			}),
	};
	return {
		directoryStorage,
		releaseResourcesFx,
		descriptor: file,
		packageId: file.packageId,
		saveKey: {
			packageId: file.packageId,
		} satisfies GameSaveStorage.Key,
		readSaved: () => saved,
		readClearCount: () => clears,
		setSaved: (bytes: Uint8Array | null) => {
			saved = bytes?.slice() ?? null;
		},
		saveStorage,
	};
};

/** Registers the per-test Worker transport stub that every createGameFx session test runs on and returns the reader of its Scope. */
export const installWorkerTransportFn = () => {
	let transportScope: Scope.Closeable;
	beforeEach(async () => {
		installTestImageBitmap();
		transportScope = Effect.runSync(Scope.make());
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
	});
	afterEach(async () => {
		await Effect.runPromise(Scope.close(transportScope, Exit.void));
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});
	return () => transportScope;
};
