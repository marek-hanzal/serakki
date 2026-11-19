import type { z } from "zod";
import { useCallback } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

export namespace useNoteLinkPickersController {
	export interface Props {
		readonly itemUids: ReadonlyArray<number>;
		readonly resourceUids: ReadonlyArray<number>;
		readonly disabled: boolean;
		readonly onItemUidsChangeFn: (itemUids: ReadonlyArray<number>) => void;
		readonly onResourceUidsChangeFn: (resourceUids: ReadonlyArray<number>) => void;
	}
	export interface Output {
		readonly includeItemFn: (item: ItemSchema.Type) => boolean;
		readonly includeResourceFn: (resource: z.infer<typeof ResourceProjectionSchema>) => boolean;
		readonly addItemFn: (itemUid: number) => void;
		readonly addResourceFn: (resourceUid: number) => void;
	}
}

/** Admits existing, unlinked references into the caller's draft without keeping another link list. */
export const useNoteLinkPickersController = ({
	itemUids,
	resourceUids,
	disabled,
	onItemUidsChangeFn,
	onResourceUidsChangeFn,
}: useNoteLinkPickersController.Props): useNoteLinkPickersController.Output => {
	const project = useStudioProject();
	const includeItemFn = useCallback(
		(item: ItemSchema.Type) => !itemUids.includes(item.uid),
		[
			itemUids,
		],
	);
	const includeResourceFn = useCallback(
		(resource: z.infer<typeof ResourceProjectionSchema>) =>
			!resourceUids.includes(resource.uid),
		[
			resourceUids,
		],
	);
	const addItemFn = useCallback(
		(itemUid: number) => {
			const item = project.config.itemById.get(itemUid);
			if (disabled || item === undefined || itemUids.includes(item.uid)) return;
			onItemUidsChangeFn([
				...itemUids,
				item.uid,
			]);
		},
		[
			project.config.itemById,
			disabled,
			itemUids,
			onItemUidsChangeFn,
		],
	);
	const addResourceFn = useCallback(
		(resourceUid: number) => {
			if (
				disabled ||
				resourceUids.includes(resourceUid) ||
				!project.resources.some((resource) => resource.uid === resourceUid)
			)
				return;
			onResourceUidsChangeFn([
				...resourceUids,
				resourceUid,
			]);
		},
		[
			project.resources,
			disabled,
			resourceUids,
			onResourceUidsChangeFn,
		],
	);
	return {
		includeItemFn,
		includeResourceFn,
		addItemFn,
		addResourceFn,
	};
};
