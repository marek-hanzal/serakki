import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/diagnostics/fx/createElectronDiagnosticsFilesFx";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { Effect, Fiber, Layer, type Scope } from "effect";
import { vi } from "vitest";
import type { createGameWorkerClientFx as GameWorkerClientFactory } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";

import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { Preferences } from "~/settings/service/Preferences";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createTestPreferencesFx } from "~test/support/fx/createTestPreferencesFx";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/renderer/fx/createRendererLifecycleFx";

import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/data/fx/createElectronApplicationUserDataFx";
import { ApplicationHardReset } from "~/data/service/ApplicationHardReset";
import { createElectronApplicationHardResetFx } from "~/data/fx/createElectronApplicationHardResetFx";

// Refresh acquires a real Board session. Use the test host's scoped MessageChannel
// through the same Worker constructor as the application.
vi.mock("~/game-worker/fx/createGameWorkerClientFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/game-worker/fx/createGameWorkerClientFx")>();
	const defaultWorker = globalThis.Worker;
	return {
		createGameWorkerClientFx: (props: GameWorkerClientFactory.Props) =>
			Effect.gen(function* () {
				const clientFx = original.createGameWorkerClientFx(props);
				if (globalThis.Worker !== defaultWorker) return yield* clientFx;
				const transport = yield* createGameWorkerTransportFixtureFx();
				const context = yield* Effect.context<Scope.Scope>();
				return yield* Effect.uninterruptibleMask((restore) =>
					Effect.suspend(() => {
						const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
						Object.defineProperty(globalThis, "Worker", {
							configurable: true,
							value: transport.Worker,
							writable: true,
						});
						try {
							// The client constructs its Worker before suspending for session.open.
							const opening = Effect.runForkWith(context)(restore(clientFx));
							return restore(Fiber.join(opening)).pipe(
								Effect.onInterrupt(() => Fiber.interrupt(opening)),
							);
						} finally {
							if (previous === undefined)
								Reflect.deleteProperty(globalThis, "Worker");
							else Object.defineProperty(globalThis, "Worker", previous);
						}
					}),
				);
			}),
	};
});

const RendererAtomRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry);

// Native groups are resolved at invocation: command Atom construction must not
// require a mounted preload bridge during SSR or renderer-module admission.
const InstalledStorageLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectoryStorage,
		createTestGameDirectoryStorageFx(() => readTestRendererApiFn().directory),
	),
	Layer.effect(
		GameSaveStorage,
		createTestGameSaveStorageFx(() => readTestRendererApiFn().save),
	),
);

const RendererPlatformCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectorySelection,
		createElectronGameDirectorySelectionFx(() =>
			readTestRendererApiFn().directory.selectImportFileFn(),
		),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	Layer.effect(
		ApplicationDiagnostics,
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
	),
	Layer.effect(
		ApplicationHardReset,
		createElectronApplicationHardResetFx(() => readTestRendererApiFn().userData),
	),
);

const RendererProcessCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(GameDirectoryCatalog, createGameDirectoryCatalogFx()),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle),
	),
).pipe(Layer.provideMerge(InstalledStorageLayer));

const PreferencesLayer = Layer.mergeAll(
	Layer.effect(Preferences, PlayerPreferences).pipe(
		Layer.provideMerge(Layer.effect(PlayerPreferences, createTestPreferencesFx())),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
);

const InstalledRendererGameLayer = InstalledGameLayer((effect) =>
	RendererRuntime.runSync(effect),
).pipe(
	Layer.provideMerge(
		Layer.mergeAll(
			PreferencesLayer,
			RendererAtomRegistryLayer,
			InstalledStorageLayer,
			RendererPlatformCapabilitiesLayer,
			RendererProcessCapabilitiesLayer,
		),
	),
);

/** Callback service composition for higher-level tests; HTTP and Electron host admission have separate owning suites. */
export const TestRendererLayer = Layer.mergeAll(
	RendererAtomRegistryLayer,
	RendererProcessCapabilitiesLayer,
	RendererPlatformCapabilitiesLayer,
	Layer.succeed(PlatformOverlay, {
		readFx: Effect.succeed({
			type: "absent",
		} as const),
		openFx: () =>
			Effect.fail(
				new PlatformOverlayError({
					message: "No platform overlay is selected.",
				}),
			),
	}),
	PreferencesLayer,
	InstalledRendererGameLayer,
).pipe(Layer.provideMerge(TestEngineImageLayer));
