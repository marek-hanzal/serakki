import { z } from "zod";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { StateSchema } from "./StateSchema";

/** Save/parity capture reads these owners under the runtime write lock. */
export const CheckpointSchema = z
	.strictObject({
		sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
		identityCursor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
		random: GameRandomStateSchema,
		state: StateSchema,
	})
	.superRefine(({ identityCursor, state }, context) => {
		const issued = new Set<number>();
		const checkRoleFn = (id: number, path: (string | number)[]) => {
			if (id > identityCursor || issued.has(id))
				context.addIssue({
					code: "custom",
					path,
					message:
						"Runtime roles must be unique and no greater than the identity cursor.",
				});
			issued.add(id);
		};
		for (const [index, row] of state.spaces.entries())
			checkRoleFn(row.id, [
				"state",
				"spaces",
				index,
				"id",
			]);
		for (const [index, item] of state.items.entries()) {
			checkRoleFn(item.id, [
				"state",
				"items",
				index,
				"id",
			]);
			checkRoleFn(item.revision, [
				"state",
				"items",
				index,
				"revision",
			]);
			if (item.itemHoldId !== undefined)
				checkRoleFn(item.itemHoldId, [
					"state",
					"items",
					index,
					"itemHoldId",
				]);
		}
		for (const [index, job] of state.jobs.entries())
			checkRoleFn(job.id, [
				"state",
				"jobs",
				index,
				"id",
			]);
	})
	.meta({
		id: "CheckpointSchema",
		description:
			"One complete committed world, outside-rollback identity cursor and world random stream.",
	});

export type CheckpointSchema = typeof CheckpointSchema;

export namespace CheckpointSchema {
	export type Type = z.infer<CheckpointSchema>;
}
