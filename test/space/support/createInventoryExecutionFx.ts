import { Effect } from "effect";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import {
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/game-session/fx/createGameSession.test/fixture";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "./inventoryTestConfig";

/** Finite product commands and explicit cold receipts; no mutable test Runtime. */
export const createInventoryExecutionFx = (
	config: GameConfigSchema.Type = inventoryTestConfigFn(),
	checkpoint: CheckpointSchema.Type = inventoryCheckpointFn(),
) =>
	Effect.gen(function* () {
		const fixture = yield* createSessionFixtureFx({
			open: {
				...createSessionOpenFn(config),
				initial: {
					kind: "restore",
					checkpoint,
				},
				diagnostics: {
					projectId: "inventory-test",
					projectRevision: 0,
				},
			},
		});
		const stateFx = fixture.checkpointFx.pipe(Effect.map(({ state }) => state));
		const advanceFx = (steps: number) =>
			fixture.commandFx({
				op: "simulation.advance",
				payload: {
					steps,
				},
			});
		const startFx = (ownerItemId: number, productionUid: number) =>
			fixture.commandFx({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
				},
			});
		const completeLineFx = (ownerItemId: number, productionUid: number) =>
			Effect.gen(function* () {
				yield* startFx(ownerItemId, productionUid);
				yield* advanceFx(1);
				return yield* stateFx;
			});
		const enterFx = (ownerItemId: number) => completeLineFx(ownerItemId, U.enter);
		const removeFx = (itemId: number) =>
			Effect.gen(function* () {
				const item = (yield* stateFx).items.find(({ id }) => id === itemId);
				if (item === undefined) throw new Error("Missing exact removal subject.");
				yield* fixture.commandFx({
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId,
							revision: item.revision,
						},
					},
				});
				return yield* stateFx;
			});
		const interactFx = (sourceId: number, targetId: number) =>
			Effect.gen(function* () {
				const state = yield* stateFx;
				const source = state.items.find(({ id }) => id === sourceId);
				const target = state.items.find(({ id }) => id === targetId);
				if (source === undefined || target === undefined)
					throw new Error("Missing exact interaction participants.");
				return yield* fixture.commandFx({
					op: "interaction.execute",
					payload: {
						kind: "exact",
						source: {
							itemId: source.id,
							revision: source.revision,
							location: source.location,
						},
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision,
							},
						},
					},
				});
			});
		const navigationFx = fixture.execution.captureDiagnosticsFx.pipe(
			Effect.map(
				({ history }) =>
					history.entries
						.at(-1)
						?.events.filter(({ type }) => type === "current-space:changed")
						.map(({ details }) => details) ?? [],
			),
		);
		return {
			...fixture,
			stateFx,
			advanceFx,
			startFx,
			completeLineFx,
			enterFx,
			removeFx,
			interactFx,
			navigationFx,
		};
	});
