import { Effect } from "effect";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import {
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/engine-worker/support/createSessionFixtureFx";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "./inventoryTestConfig";

/** Finite product commands, Studio world inspection and manual-save checkpoints; no mutable test Runtime. */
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
			},
		});
		// Observing the Board makes the native presentation classify each navigation into its notice.
		fixture.execution.setSelectionFn({
			viewRevision: 1,
			boardObservationRevision: 1,
			detail: null,
		});
		const stateFx = fixture.inspectFx.pipe(Effect.map(({ state }) => state));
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
		/** Removes a Warehouse through its authored Discard Line, also while the player is inside its Room. */
		const discardFx = (ownerItemId: number) => completeLineFx(ownerItemId, U.discard);
		const removeFx = (itemId: number) =>
			Effect.gen(function* () {
				const item = (yield* stateFx).items.find(({ id }) => id === itemId);
				if (item === undefined) throw new Error("Missing exact removal subject.");
				yield* fixture.commandFx({
					op: "item.remove",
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
		const navigationFx = fixture.execution
			.readProjectionFx(null)
			.pipe(Effect.map((projection) => projection?.view.board?.navigationNotice ?? null));
		return {
			...fixture,
			stateFx,
			advanceFx,
			startFx,
			completeLineFx,
			enterFx,
			discardFx,
			removeFx,
			interactFx,
			navigationFx,
		};
	});
