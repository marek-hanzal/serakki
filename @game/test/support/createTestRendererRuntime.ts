import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import * as Atom from "effect/reactivity/Atom";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createTestCheatAvailabilityPreferencesFx } from "~test/support/fx/createTestCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createTestAppearanceAccentPreferencesFx } from "~test/support/fx/createTestAppearanceAccentPreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createTestLastPlayedPackageFx } from "~test/support/fx/createTestLastPlayedPackageFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/application-data/fx/createElectronApplicationUserDataFx";

export interface TestRendererRuntimeProps {
	readonly applicationDiagnostics?: ApplicationDiagnostics;
	readonly diagnosticsFiles?: DiagnosticsFiles;
	readonly gameDirectorySelection?: GameDirectorySelection;
	readonly lastPlayedPackage?: LastPlayedPackage;
	readonly gameIncidentStorage?: GameIncidentStorage;
	readonly clipboard?: Clipboard;

	readonly applicationUserData?: ApplicationUserData;

	readonly directoryStorage?: GameDirectoryStorage;
	readonly gameSaveStorage?: GameSaveStorage;
	readonly directoryCatalog?: GameDirectoryCatalog;
	readonly rendererLifecycle?: RendererLifecycle;
	readonly soundPreferences?: SoundPreferences;
	readonly cheatAvailabilityPreferences?: CheatAvailabilityPreferences;
	readonly simpleModePreferences?: SimpleModePreferences;
	readonly graphicsPreferences?: GraphicsPreferences;
	readonly gameOnboardingPreferences?: GameOnboardingPreferences;
	readonly appearanceAccentPreferences?: AppearanceAccentPreferences;
	readonly windowModePreferences?: WindowModePreferences;

	/** Null deliberately omits a capability; undefined retains the native test default. */

	readonly clearSaveFx?: Parameters<typeof GameEngineResourceLayer>[0]["clearSaveFx"];
	readonly createResourceFx: (
		packageId: string,
	) => Effect.Effect<InstalledGameEngineResource, unknown>;
}

/** Creates one isolated renderer runtime with fresh Atom and Game lifecycle authorities. */
export const createTestRendererRuntime = ({
	diagnosticsFiles = Effect.runSync(
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	gameDirectorySelection = Effect.runSync(
		createElectronGameDirectorySelectionFx(() =>
			readTestRendererApiFn().directory.selectImportFileFn(),
		),
	),
	applicationDiagnostics = Effect.runSync(
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	lastPlayedPackage = Effect.runSync(
		createTestLastPlayedPackageFx(() => readTestRendererApiFn().launcher),
	),
	gameIncidentStorage = Effect.runSync(
		createTestGameIncidentStorageFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.incident,
		),
	),
	clipboard = Effect.runSync(createElectronClipboardFx(() => readTestRendererApiFn().clipboard)),
	applicationUserData = Effect.runSync(
		createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
	),

	directoryStorage = Effect.runSync(
		createTestGameDirectoryStorageFx(() => readTestRendererApiFn().directory),
	),
	gameSaveStorage = Effect.runSync(
		createTestGameSaveStorageFx(() => readTestRendererApiFn().save),
	),
	clearSaveFx = () => Effect.void,
	createResourceFx,
	directoryCatalog,
	rendererLifecycle,
	soundPreferences = Effect.runSync(
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	cheatAvailabilityPreferences = Effect.runSync(
		createTestCheatAvailabilityPreferencesFx(() => readTestRendererApiFn().cheats),
	),
	simpleModePreferences = {
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
	graphicsPreferences = {
		readFx: Effect.succeed(defaultGraphicsSettings),
		writeFx: () => Effect.void,
	},
	gameOnboardingPreferences = {
		readWriteRevisionFn: () => 0,
		acknowledgeIfUnchangedFx: () => Effect.void,
		readFx: Effect.succeed(false),
		writeFx: () => Effect.void,
	},
	appearanceAccentPreferences = Effect.runSync(
		createTestAppearanceAccentPreferencesFx(() => readTestRendererApiFn().appearance),
	),
	windowModePreferences = Effect.runSync(
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
}: TestRendererRuntimeProps) => {
	const atomRegistry = AtomRegistry.make({
		scheduleTask,
	});
	const lifecycleLayer = Layer.effect(
		RendererLifecycle,
		(rendererLifecycle === undefined
			? createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle)
			: Effect.succeed(rendererLifecycle)
		).pipe(Effect.tap((owner) => Atom.set(RendererLifecycleOwnerAtom, owner))),
	).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry)));
	const rendererRuntime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(DiagnosticsFiles, diagnosticsFiles),
			Layer.succeed(GameDirectorySelection, gameDirectorySelection),
			Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
			Layer.succeed(ApplicationDiagnostics, applicationDiagnostics),
			Layer.succeed(LastPlayedPackage, lastPlayedPackage),
			Layer.succeed(GameIncidentStorage, gameIncidentStorage),
			Layer.succeed(Clipboard, clipboard),
			Layer.succeed(ApplicationUserData, applicationUserData),

			Layer.succeed(GameDirectoryStorage, directoryStorage),
			Layer.succeed(GameSaveStorage, gameSaveStorage),
			Layer.succeed(InstalledGameFactory, {
				createFx: () =>
					Effect.die("This fixture supplies exact installed resources directly."),
			}),
			Layer.effect(
				GameDirectoryCatalog,
				(directoryCatalog === undefined
					? createGameDirectoryCatalogFx().pipe(
							Effect.provideService(GameDirectoryStorage, directoryStorage),
						)
					: Effect.succeed(directoryCatalog)
				).pipe(Effect.tap((owner) => Atom.set(GameDirectoryCatalogOwnerAtom, owner))),
			).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry))),
			lifecycleLayer,
			Layer.succeed(SoundPreferences, soundPreferences),
			Layer.succeed(CheatAvailabilityPreferences, cheatAvailabilityPreferences),
			Layer.succeed(SimpleModePreferences, simpleModePreferences),
			Layer.succeed(GraphicsPreferences, graphicsPreferences),
			Layer.succeed(GameOnboardingPreferences, gameOnboardingPreferences),
			Layer.succeed(AppearanceAccentPreferences, appearanceAccentPreferences),
			Layer.succeed(WindowModePreferences, windowModePreferences),
			GameEngineResourceLayer({
				clearSaveFx,
				createResourceFx,
			}),
		),
	);
	return {
		atomRegistry,
		rendererRuntime,
	};
};

/** Creates and adopts one exact active Game through the public scoped service contract. */
export const adoptTestGameEngineResourceFx = Effect.fn("adoptTestGameEngineResourceFx")(
	(packageId: string) =>
		Effect.scoped(
			Effect.gen(function* () {
				const service = yield* GameEngineResourceFx;
				const lease = yield* service.acquireLeaseFx({
					packageId,
				});
				return yield* service.adoptLeaseFx(lease);
			}),
		),
);
