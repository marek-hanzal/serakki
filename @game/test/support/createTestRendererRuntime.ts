import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/diagnostics/fx/createElectronDiagnosticsFilesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import * as Atom from "effect/reactivity/Atom";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/renderer/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/renderer/atom/RendererLifecycleOwnerAtom";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { Preferences } from "~/settings/service/Preferences";
import { createTestPreferencesFx } from "~test/support/fx/createTestPreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";

import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/data/fx/createElectronApplicationUserDataFx";
import { ApplicationHardReset } from "~/data/service/ApplicationHardReset";
import { createElectronApplicationHardResetFx } from "~/data/fx/createElectronApplicationHardResetFx";

export interface TestRendererRuntimeProps {
	readonly applicationDiagnostics?: ApplicationDiagnostics;
	readonly diagnosticsFiles?: DiagnosticsFiles;
	readonly gameDirectorySelection?: GameDirectorySelection;

	readonly applicationUserData?: ApplicationUserData;

	readonly directoryStorage?: GameDirectoryStorage;
	readonly gameSaveStorage?: GameSaveStorage;
	readonly directoryCatalog?: GameDirectoryCatalog;
	readonly rendererLifecycle?: RendererLifecycle;
	readonly preferences?: PlayerPreferences;
	readonly windowModePreferences?: WindowModePreferences;

	/** Null deliberately omits a capability; undefined retains the native test default. */

	readonly clearSaveFx?: createGameEngineResourceServiceFx.Dependencies["clearSaveFx"];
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
	preferences = Effect.runSync(createTestPreferencesFx()),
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
			Layer.succeed(ApplicationUserData, applicationUserData),
			Layer.effect(
				ApplicationHardReset,
				createElectronApplicationHardResetFx(() => readTestRendererApiFn().userData),
			),

			Layer.succeed(GameDirectoryStorage, directoryStorage),
			Layer.succeed(GameSaveStorage, gameSaveStorage),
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
			Layer.succeed(PlayerPreferences, preferences),
			// The same client serves Game's player preferences and their shared core.
			Layer.succeed(Preferences, preferences),
			Layer.succeed(WindowModePreferences, windowModePreferences),
			Layer.effect(
				GameEngineResourceFx,
				createGameEngineResourceServiceFx({
					clearSaveFx,
					createResourceFx,
				}),
			),
		),
	);
	return {
		atomRegistry,
		rendererRuntime,
	};
};

/** Opens one exact active Game through the public lifetime owner. */
export const adoptTestGameEngineResourceFx = Effect.fn("adoptTestGameEngineResourceFx")(
	(packageId: string) =>
		Effect.flatMap(GameEngineResourceFx, (service) =>
			service.openFx({
				packageId,
			}),
		),
);

/** Reads the owner's current active Game, or null while it holds none. */
export const readTestCurrentGameFn = (
	rendererRuntime: Pick<ManagedRuntime.ManagedRuntime<GameEngineResourceFx, never>, "runSync">,
) => {
	const state = rendererRuntime.runSync(
		Effect.flatMap(GameEngineResourceFx, (service) => service.currentFx),
	);
	return state._tag === "Active" ? state.resource : null;
};
