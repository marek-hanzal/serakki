import { z } from "zod";

/** The finite vocabulary of committed gameplay facts that presentation cues by name. */
export const GameEventEnumSchema = z
	.enum({
		SpaceInit: "space:init",
		CurrentSpaceChanged: "current-space:changed",
		JobStarted: "job:started",
		JobCompleted: "job:completed",
		JobAborted: "job:aborted",
		ItemInteracted: "item:interacted",
		ItemSpawned: "item:spawned",
		ItemPlaced: "item:placed",
		ItemMoved: "item:moved",
		ItemSwapped: "item:swapped",
		ItemConsumed: "item:consumed",
		ItemDisappeared: "item:disappeared",
	})
	.meta({
		id: "GameEventEnumSchema",
		description: "The finite vocabulary of committed gameplay facts that presentation cues by name.",
	});
