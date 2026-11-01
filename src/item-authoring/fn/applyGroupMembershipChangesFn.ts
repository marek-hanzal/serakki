import type { GameConfig } from "~/game-config/type/GameConfig";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GroupMembershipChanges } from "~/item-authoring/type/GroupMembershipChanges";

/** Builds one unpublished config containing every membership edit in the Item draft. */
export const applyGroupMembershipChangesFn = ({
	config,
	changes = {},
}: {
	readonly config: GameConfig;
	readonly changes?: GroupMembershipChanges;
}) => {
	const entries = Object.entries(changes);
	if (entries.length === 0)
		return {
			success: true,
			config,
		} as const;
	const itemById = new Map(config.itemById);
	for (const [itemUid, groups] of entries) {
		const item = itemById.get(itemUid);
		if (item === undefined)
			return {
				success: false,
				message: `Item ${itemUid} was deleted. Its group membership changes were not saved.`,
			} as const;
		const parsed = ItemSchema.safeParse({
			...item,
			groups: [
				...groups,
			],
		});
		if (!parsed.success)
			return {
				success: false,
				message: `Invalid group memberships for ${item.title}: ${parsed.error.message}`,
			} as const;
		itemById.set(itemUid, parsed.data);
	}
	return {
		success: true,
		config: {
			...config,
			itemById,
		},
	} as const;
};
