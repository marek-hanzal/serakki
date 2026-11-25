import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { Player } from "./Player";
import type { View } from "./View";

/** The native commands exercised by a churn cycle and its independent reads at phase boundaries. */
export type Session = {
	readonly player: Player;
	readonly view: View;
	readonly startFn: () => void;
	readonly tickFn: () => number;
	/** Measures the full native command that advances several Ticks together. */
	readonly advanceFn: (steps: number) => number;
	readonly setTimeFn: (timeOfDayMs: number) => void;
	readonly selectFn: (space: number) => void;
	readonly spawnFn: (
		itemUid: number,
		location: BoardLocationSchema.Type,
	) => CheckpointSchema.Type["state"]["items"][number];
	readonly moveFn: (
		item: CheckpointSchema.Type["state"]["items"][number],
		destination: BoardLocationSchema.Type,
	) => void;
	readonly expectOccupiedFn: (itemId: number, destination: BoardLocationSchema.Type) => void;
	readonly removeFn: (item: CheckpointSchema.Type["state"]["items"][number]) => void;
	readonly resetFn: (space: CheckpointSchema.Type["state"]["spaces"][number]) => void;
	readonly activateFn: (
		item: CheckpointSchema.Type["state"]["items"][number],
	) => CheckpointSchema.Type["state"]["jobs"][number];
	readonly startJobFn: (
		ownerItemId: number,
		productionUid: number,
	) => CheckpointSchema.Type["state"]["jobs"][number];
	readonly cancelFn: (job: CheckpointSchema.Type["state"]["jobs"][number]) => void;
	readonly readFn: (operation: GameWorkerExecution.Query) => GameWorkerExecution.QueryResult;
	readonly observeFn: (expectedReset?: boolean) => CheckpointSchema.Type;
	readonly restoreFn: () => CheckpointSchema.Type;
	readonly statsFn: () => {
		commands: number;
		publications: number;
		restores: number;
	};
	readonly freeFn: () => void;
};
