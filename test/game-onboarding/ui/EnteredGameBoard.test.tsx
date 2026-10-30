import { startFx } from "~/game-start/fx/startFx";
// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Context, Deferred, Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { EnteredGameBoard } from "~/game-onboarding/ui/EnteredGameBoard";
import type { GameSession } from "~/game-session/type/GameSession";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const probes = vi.hoisted(
	(): {
		readyFn?: () => () => void;
		game?: GameSession;
	} => ({}),
);
vi.mock("~/game-presentation/ui/usePackageGameEngine", () => ({
	usePackageGameEngine: () => {
		if (probes.game === undefined) throw new Error("Missing test Game.");
		return probes.game;
	},
}));
vi.mock("~/game-shell/ui/PlayableBoard", () => ({
	PlayableBoard: ({
		onBoardRuntimeReadyFn,
	}: {
		readonly onBoardRuntimeReadyFn: () => () => void;
	}) => {
		probes.readyFn = onBoardRuntimeReadyFn;
		return null;
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("publishes the first ready Board to mounted Settings, settles its save after retirement and preserves a manual reset across remount and restore", async () => {
	const writeSeenFn = vi.fn<(seen: boolean) => void>();
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effectContext(
				Effect.gen(function* () {
					const preferences = yield* createPreferencesFx({
						readFx: Effect.succeed(null),
						writeFx: () => Effect.void,
					});
					return Context.make(GameOnboardingPreferences, {
						readFx: preferences.gameOnboardingPreferences.readFx,
						writeFx: (seen) =>
							preferences.gameOnboardingPreferences
								.writeFx(seen)
								.pipe(Effect.tap(() => Effect.sync(() => writeSeenFn(seen)))),
					}).pipe(Context.add(SimpleModePreferences, preferences.simpleModePreferences));
				}),
			),
		),
	);
	const preferences = await RendererRuntime.runPromise(GameOnboardingPreferences);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const Settings = () => {
		const model = useSettingsModel({
			onBackFx: Effect.void,
		});
		return (
			<ModelProvider model={model}>
				<SettingsGame />
			</ModelProvider>
		);
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: Settings,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	const renderBoardFn = (mounted: boolean) =>
		root.render(
			<RegistryContext value={RendererAtomRegistry}>
				<RouterProvider router={router} />
				{mounted ? <EnteredGameBoard /> : null}
			</RegistryContext>,
		);
	const releaseSave = Deferred.makeUnsafe<void>();
	const saved: StateSchema.Type[] = [];
	let persisted: StateSchema.Type | undefined;
	const config = prepareGameConfigFn(testGameDirectoryConfig);
	const first = await createTestGameSession({
		config,
		startPaused: true,
		tickIntervalMs: 60_000,
		save: {
			intervalMs: 60_000,
			writeFx: (state) =>
				Effect.gen(function* () {
					saved.push(state);
					yield* Deferred.await(releaseSave);
					persisted = state;
				}),
		},
	});
	await Effect.runPromise(first.runFx(startFx()));
	let restored: GameSession | undefined;
	probes.game = first;
	let cleanupFn: (() => void) | undefined;
	const readyFn = () => {
		if (probes.readyFn === undefined) throw new Error("Missing Board readiness callback.");
		cleanupFn = probes.readyFn();
	};
	try {
		await router.load();
		await act(async () => renderBoardFn(true));
		const checkbox = container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsTutorialSeen"] input',
		);
		if (checkbox === null) throw new Error("Missing tutorial completion control.");
		await vi.waitFor(() => expect(checkbox.disabled).toBe(false));
		expect(checkbox.checked).toBe(false);
		expect(writeSeenFn).not.toHaveBeenCalled();
		expect(saved).toHaveLength(0);
		expect(first.getSnapshotFn().entrySeen).toBe(false);
		await act(async () => readyFn());
		await vi.waitFor(() => expect(checkbox.checked).toBe(true));
		expect(container.querySelector('[data-ui="SettingsTutorialSeen"] input')).toBe(checkbox);
		expect(await Effect.runPromise(preferences.readFx)).toBe(true);
		expect(writeSeenFn).toHaveBeenCalledExactlyOnceWith(true);
		expect(first.getSnapshotFn().entrySeen).toBe(true);
		expect(persisted).toBeUndefined();
		await act(async () => {
			cleanupFn?.();
			renderBoardFn(false);
		});
		await act(async () => {
			Effect.runSync(Deferred.succeed(releaseSave, undefined));
		});
		await vi.waitFor(() => expect(persisted?.entrySeen).toBe(true));
		expect(saved).toHaveLength(1);
		await vi.waitFor(() => expect(checkbox.disabled).toBe(false));
		await act(async () => checkbox.click());
		await vi.waitFor(() => expect(checkbox.checked).toBe(false));
		expect(await Effect.runPromise(preferences.readFx)).toBe(false);
		await act(async () => renderBoardFn(true));
		await act(async () => readyFn());
		expect(writeSeenFn.mock.calls.map(([next]) => next)).toEqual([
			true,
			false,
		]);
		expect(await Effect.runPromise(preferences.readFx)).toBe(false);
		expect(checkbox.checked).toBe(false);
		await act(async () => {
			cleanupFn?.();
			renderBoardFn(false);
		});
		if (persisted === undefined) throw new Error("Entry acknowledgement was not saved.");
		restored = await createTestGameSession({
			config,
			state: persisted,
			startPaused: true,
			tickIntervalMs: 60_000,
		});
		probes.game = restored;
		await act(async () => renderBoardFn(true));
		await act(async () => readyFn());
		expect(writeSeenFn.mock.calls.map(([next]) => next)).toEqual([
			true,
			false,
		]);
		expect(restored.getSnapshotFn().entrySeen).toBe(true);
		expect(await Effect.runPromise(preferences.readFx)).toBe(false);
		expect(checkbox.checked).toBe(false);
		expect(container.querySelector('[data-ui="SettingsTutorialSeen"] input')).toBe(checkbox);
	} finally {
		Effect.runSync(Deferred.succeed(releaseSave, undefined));
		cleanupFn?.();
		await act(async () => root.unmount());
		container.remove();
		await Effect.runPromise(first.disposeWithoutSaveFx);
		if (restored !== undefined) await Effect.runPromise(restored.disposeWithoutSaveFx);
		await RendererRuntime.dispose();
		RendererAtomRegistry.dispose();
	}
});
