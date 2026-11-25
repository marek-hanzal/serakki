import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Groups a canonical read by its actual Board identities for phase checks. */
export const groupItemsFn = (items: CheckpointSchema.Type["state"]["items"]) => {
	const boards = new Map<number, CheckpointSchema.Type["state"]["items"]>();
	for (const item of items) {
		const { space } = item.location;
		const occupants = boards.get(space);
		if (occupants) occupants.push(item);
		else
			boards.set(space, [
				item,
			]);
	}
	return boards;
};
