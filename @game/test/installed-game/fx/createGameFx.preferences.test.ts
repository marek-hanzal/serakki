// long-file: 318 lines; two createGameFx global-preference adoption scenarios, during drag/restore and during bootstrap; the bulk is the scripted preference, Worker and save steps each one walks.
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { SettingsCommandAtom } from "~/settings/atom/SettingsCommandAtom";
import { setSimpleModePreferenceAtom } from "~/settings/atom/setSimpleModePreferenceAtom";
import { SimpleModePreferenceAtom } from "~/settings/atom/SimpleModePreferenceAtom";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { FixedPreferences } from "~test/support/FixedPreferences";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";

import { Effect, Exit, Layer, Scope } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameDirectoryTestUids as U } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createActiveGameFx,
	createStorages,
	installWorkerTransportFn,
} from "./createGameFx.test/fixture";

describe("createGameFx preferences", () => {
	installWorkerTransportFn();

	it("uses current global preferences during drag and restore while preserving world and cheat history", async () => {
		const storages = await createStorages("1.0", "# Welcome");
		const registry = AtomRegistry.make();
		const scope = Effect.runSync(Scope.make());
		const preferences = await Effect.runPromise(
			createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(scope)),
		);
		const selectFn = async (simpleMode: boolean, cheats: boolean) => {
			await Effect.runPromise(
				preferences.updateFx({
					simpleMode,
				}),
			);
			registry.set(SimpleModePreferenceAtom, simpleMode);
			await Effect.runPromise(
				preferences.updateFx({
					cheats,
				}),
			);
			registry.set(CheatAvailabilityAtom, cheats);
		};
		const loadFn = () =>
			Effect.runPromise(
				createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: storages.saveStorage,
					preferences: {
						...FixedPreferences,
						...preferences,
					},
					registry,
				}),
			);
		const readAssistanceFn = async (game: Awaited<ReturnType<typeof loadFn>>) => {
			const stopFn = game.observeBoardFn();
			const board = await game.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected ready Board.");
			const source = board.value.board.actors[0];
			if (source === undefined) throw new Error("Expected initial Water.");
			const interactionId = game.allocateInteractionIdFn();
			await game.requestFn({
				op: "interaction.start",
				payload: {
					origin: {
						kind: "tool",
					},
					interactionId,
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: {
							space: board.value.board.space,
							position: source.position,
						},
					},
				},
			});
			return {
				stopFn,
				interactionId,
			};
		};
		let game: Awaited<ReturnType<typeof loadFn>> | undefined;
		try {
			await selectFn(true, true);
			game = await loadFn();
			const first = game;
			const drag = await readAssistanceFn(first);
			const assistanceFn = (activeGame: typeof first) => {
				const interaction = activeGame.getViewFn().view.interaction;
				return interaction?.state === "active" ? interaction.assistance.enabled : undefined;
			};
			await vi.waitFor(() => expect(assistanceFn(first)).toBe(true));
			await selectFn(false, false);
			await vi.waitFor(() => {
				expect(first.getStatusFn().cheats.enabled).toBe(false);
				expect(assistanceFn(first)).toBe(false);
				expect(first.getViewFn().view.interaction?.interactionId).toBe(drag.interactionId);
			});
			await expect(
				first.requestFn({
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.water,
					},
				}),
			).rejects.toMatchObject({
				code: "cheats-disabled",
			});
			await selectFn(true, true);
			await vi.waitFor(() => expect(assistanceFn(first)).toBe(true));
			await first.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId: drag.interactionId,
				},
			});
			drag.stopFn();
			const spawned = await first.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
				},
			});
			await first.requestFn({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: true,
				},
			});
			await first.requestFn({
				op: "save.flush",
				payload: {},
			});
			const bytes = storages.readSaved();
			if (bytes === null) throw new Error("Expected saved world.");
			const saved = await Effect.runPromise(decodeSerakkiSaveFx(bytes));
			expect(saved.checkpoint.state).not.toHaveProperty("simpleMode");
			expect(saved.checkpoint.state.cheats).toEqual({
				everEnabled: true,
				speedUpGameplay: true,
			});
			await Effect.runPromise(first.disposeFx);
			game = undefined;
			await selectFn(false, false);
			game = await loadFn();
			const restored = game;
			expect(restored.getStatusFn().cheats).toEqual({
				enabled: false,
				everEnabled: true,
				speedUpGameplay: true,
			});
			expect(restored.getStatusFn().playback.speedMultiplier).toBe(1);
			const restoredDrag = await readAssistanceFn(restored);
			await vi.waitFor(() => expect(assistanceFn(restored)).toBe(false));
			const board = await restored.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected restored Board.");
			expect(board.value.board.actors).toHaveLength(2);
			expect(board.value.board.actors.map(({ id }) => id)).toContain(spawned.itemId);
			await selectFn(true, true);
			await vi.waitFor(() => {
				expect(restored.getStatusFn().cheats.enabled).toBe(true);
				expect(assistanceFn(restored)).toBe(true);
			});
			await restored.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId: restoredDrag.interactionId,
				},
			});
			restoredDrag.stopFn();
		} finally {
			if (game !== undefined) await Effect.runPromise(game.disposeFx);
			registry.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("keeps an accepted global setting when it settles during Game bootstrap", async () => {
		const storages = await createStorages("1.0");
		const scope = Effect.runSync(Scope.make());
		const preferences = await Effect.runPromise(
			createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: () => Effect.void,
			}).pipe(Scope.provide(scope)),
		);
		const registry = RendererAtomRegistry;
		const bootstrapRead = Promise.withResolvers<void>();
		const releaseBootstrapRead = Promise.withResolvers<void>();
		const writeAcknowledged = Promise.withResolvers<void>();
		await Effect.runPromise(
			RendererRuntime.installFx(
				Layer.succeed(PlayerPreferences, {
					...FixedPreferences,
					readFx: preferences.readFx,
					updateFx: (patch) =>
						preferences
							.updateFx(patch)
							.pipe(Effect.andThen(Effect.promise(() => writeAcknowledged.promise))),
				}),
			),
		);
		const unmountFn = registry.mount(SettingsCommandAtom);
		const opening = Effect.runPromise(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: storages.saveStorage,
				registry,
				preferences: {
					...FixedPreferences,
					// The provisional bootstrap read predates the accepted write and settles after it.
					readFx: preferences.readFx.pipe(
						Effect.tap(() =>
							Effect.promise(() => {
								bootstrapRead.resolve();
								return releaseBootstrapRead.promise;
							}),
						),
					),
					updateFx: preferences.updateFx,
				},
			}),
		);
		let game: Awaited<typeof opening> | undefined;
		try {
			await bootstrapRead.promise;
			registry.set(SettingsCommandAtom, {
				action: "preference",
				label: "Simple mode",
				saved: false,
				runFx: (get) => get.setResult(setSimpleModePreferenceAtom, true),
			});
			await vi.waitFor(async () =>
				expect((await Effect.runPromise(preferences.readFx)).simpleMode).toBe(true),
			);
			expect(registry.get(SimpleModePreferenceAtom)).toBe(false);
			unmountFn();
			writeAcknowledged.resolve();
			await vi.waitFor(() => expect(registry.get(SimpleModePreferenceAtom)).toBe(true));
			releaseBootstrapRead.resolve();
			game = await opening;
			expect((await Effect.runPromise(preferences.readFx)).simpleMode).toBe(true);
			expect(registry.get(SimpleModePreferenceAtom)).toBe(true);
			const stopBoardFn = game.observeBoardFn();
			const board = await game.requestFn({
				op: "board.read",
				payload: {},
			});
			if (board.value.kind !== "ready") throw new Error("Expected ready Board.");
			const source = board.value.board.actors[0];
			if (source === undefined) throw new Error("Expected Water.");
			const interactionId = game.allocateInteractionIdFn();
			await game.requestFn({
				op: "interaction.start",
				payload: {
					origin: {
						kind: "tool",
					},
					interactionId,
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: {
							space: board.value.board.space,
							position: source.position,
						},
					},
				},
			});
			const current = game;
			await vi.waitFor(() =>
				expect(current.getViewFn().view.interaction).toMatchObject({
					state: "active",
					assistance: {
						enabled: true,
					},
				}),
			);
			await game.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId,
				},
			});
			stopBoardFn();
		} finally {
			writeAcknowledged.resolve();
			releaseBootstrapRead.resolve();
			const opened = game ?? (await opening);
			await Effect.runPromise(opened.disposeWithoutSaveFx);
			unmountFn();
			await RendererRuntime.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});
});
