import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GroupDraftSchema } from "~studio/group-authoring/schema/GroupDraftSchema";

export namespace replaceGroupConfigFn {
	export type Output =
		| {
				readonly success: true;
				readonly config: GameConfigSchema.Type;
		  }
		| {
				readonly success: false;
				readonly message: string;
		  };
}

/** Replaces one Group and its membership over fresh Items without storing a second membership catalogue. */
export const replaceGroupConfigFn = ({
	config,
	groupUid,
	replacement,
}: {
	readonly config: GameConfigSchema.Type;
	readonly groupUid: number;
	readonly replacement: GroupDraftSchema.Type | undefined;
}): replaceGroupConfigFn.Output => {
	if (replacement !== undefined && replacement.uid !== groupUid)
		return {
			success: false,
			message: "A Group's identity cannot change.",
		} as const;
	const members = new Set(replacement?.memberUids ?? []);
	for (const itemUid of members) {
		if (!Object.hasOwn(config.items, itemUid))
			return {
				success: false,
				message: `Item ${itemUid} no longer exists. Group membership changes were not saved.`,
			} as const;
	}
	const groups = config.groups.filter(({ uid }) => uid !== groupUid);
	if (replacement !== undefined) {
		const entry = {
			uid: replacement.uid,
			title: replacement.title,
		};
		const index = config.groups.findIndex(({ uid }) => uid === groupUid);
		groups.splice(index < 0 ? groups.length : index, 0, entry);
	}
	const items = Object.fromEntries(
		Object.entries(config.items).map(([itemUid, item]) => {
			const belongs = item.groups?.includes(groupUid) ?? false;
			const selected = members.has(Number(itemUid));
			if (belongs === selected)
				return [
					itemUid,
					item,
				];
			const { groups: currentGroups, ...fields } = item;
			const next = selected
				? [
						...(currentGroups ?? []),
						groupUid,
					]
				: (currentGroups ?? []).filter((uid) => uid !== groupUid);
			return [
				itemUid,
				next.length === 0
					? fields
					: {
							...fields,
							groups: next,
						},
			];
		}),
	);
	return {
		success: true,
		config: {
			...config,
			groups,
			items,
		},
	} as const;
};
