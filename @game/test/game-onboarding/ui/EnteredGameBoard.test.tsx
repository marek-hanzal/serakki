// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Context, Effect, Layer } from "effect";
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
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { createGameEntryAcknowledgementFx } from "~/game-onboarding/fx/createGameEntryAcknowledgementFx";

const probes = vi.hoisted(
	(): {
		readyFn?: () => () => void;
		game?: PackageGameEngine;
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

it("refreshes Settings after accepted entry survives Board retirement and preserves a manual reset across remount and an acknowledged session", async () => {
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
						...preferences.gameOnboardingPreferences,
						acknowledgeIfUnchangedFx: (revision) =>
							preferences.gameOnboardingPreferences
								.acknowledgeIfUnchangedFx(revision)
								.pipe(Effect.tap(() => Effect.sync(() => writeSeenFn(true)))),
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
	const releaseSave = Promise.withResolvers<GameWorkerProtocolSchema.SaveReceipt>();
	const saveReceipt: GameWorkerProtocolSchema.SaveReceipt = {
		coveredSequence: 1,
		status: "written",
		writeId: "test-write",
		slot: "current",
		savedAtUnixMs: 1,
	};
	const fixture = createInstalledGameFixture();
	fixture.publishStatusFn({
		...fixture.game.getStatusFn(),
		persistence: {
			...fixture.game.getStatusFn().persistence,
			enabled: true,
		},
	});
	fixture.requestFn
		.mockResolvedValueOnce({
			changed: true,
		})
		.mockImplementationOnce(() => releaseSave.promise);
	const entryOwner = Effect.runSync(
		createGameEntryAcknowledgementFx({
			game: fixture.game,
			preferences,
		}),
	);
	const first = {
		...fixture.game,
		acknowledgeEntryFx: entryOwner.acknowledgeFx,
	};
	let restored: PackageGameEngine | undefined;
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
		expect(fixture.requestFn).not.toHaveBeenCalled();

		await act(async () => readyFn());
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(2));
		expect(fixture.requestFn.mock.calls.map(([request]) => request.op)).toEqual([
			"game.acknowledgeEntry",
			"save.flush",
		]);
		expect(await Effect.runPromise(preferences.readFx)).toBe(true);
		expect(writeSeenFn).toHaveBeenCalledExactlyOnceWith(true);

		await act(async () => {
			cleanupFn?.();
			renderBoardFn(false);
		});
		await act(async () => {
			releaseSave.resolve(saveReceipt);
		});
		await vi.waitFor(() => expect(checkbox.checked).toBe(true));
		expect(container.querySelector('[data-ui="SettingsTutorialSeen"] input')).toBe(checkbox);
		expect(fixture.requestFn).toHaveBeenCalledTimes(2);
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
		const restoredFixture = createInstalledGameFixture();
		restoredFixture.requestFn.mockResolvedValue({
			changed: false,
		});
		const restoredOwner = Effect.runSync(
			createGameEntryAcknowledgementFx({
				game: restoredFixture.game,
				preferences,
			}),
		);
		restored = {
			...restoredFixture.game,
			acknowledgeEntryFx: restoredOwner.acknowledgeFx,
		};
		probes.game = restored;
		await act(async () => renderBoardFn(true));
		await act(async () => readyFn());
		expect(writeSeenFn.mock.calls.map(([next]) => next)).toEqual([
			true,
			false,
		]);

		expect(await Effect.runPromise(preferences.readFx)).toBe(false);
		expect(checkbox.checked).toBe(false);
		expect(container.querySelector('[data-ui="SettingsTutorialSeen"] input')).toBe(checkbox);
	} finally {
		releaseSave.resolve(saveReceipt);
		cleanupFn?.();
		await act(async () => root.unmount());
		container.remove();
		await Effect.runPromise(entryOwner.retireFx);
		await Effect.runPromise(first.disposeWithoutSaveFx);
		if (restored !== undefined) await Effect.runPromise(restored.disposeWithoutSaveFx);
		await RendererRuntime.dispose();
		RendererAtomRegistry.dispose();
	}
});
