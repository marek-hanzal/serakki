import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

type Item = CheckpointSchema.Type["state"]["items"][number];

/** Commands from the mounted Board, with a client gesture ID for each hold. */
export type Player = {
	readonly setSimpleModeFn: (simpleMode: boolean) => void;
	readonly activateFn: (item: Item) => number;
	readonly cancelJobFn: (item: Item, jobId: number) => boolean;
	readonly startJobFn: (
		item: Item,
		productionUid: number,
	) => CheckpointSchema.Type["state"]["jobs"][number];
	readonly holdFn: (item: Item) => number;
	readonly cancelFn: (interactionId: number) => void;
	readonly hoverFn: (
		interactionId: number,
		location: BoardLocationSchema.Type,
		occupant?: Item,
	) => Extract<
		GameViewSchema.Interaction,
		{
			state: "active";
		}
	>;
	readonly dropFn: (
		interactionId: number,
		location: BoardLocationSchema.Type,
		occupant?: Item,
	) => DropItemResultSchema.Type;
	/** Drops without a hold using either a Board identity or exact observed revisions. */
	readonly directDropFn: (
		kind: "exact" | "semantic",
		source: Item,
		location: BoardLocationSchema.Type,
		occupant?: Item,
	) => DropItemResultSchema.Type;
	readonly swapFn: (
		interactionId: number,
		source: Item,
		target: Item,
	) => Extract<
		DropItemResultSchema.Type,
		{
			kind: "swap";
		}
	>;
};
