import { useCallback } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

export namespace useNoteLinkPickersController {
	export interface Props {
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
		readonly disabled: boolean;
		readonly onItemUidsChangeFn: (itemUids: ReadonlyArray<string>) => void;
		readonly onResourceUidsChangeFn: (resourceUids: ReadonlyArray<string>) => void;
	}
	export interface Output {
		readonly includeItemFn: (item: ItemSchema.Type) => boolean;
		readonly includeResourceFn: (resource: ProjectResourceSchema.Type) => boolean;
		readonly addItemFn: (itemUid: string) => void;
		readonly addResourceFn: (resourceUid: string) => void;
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
	const project = useEditorProject();
	const includeItemFn = useCallback(
		(item: ItemSchema.Type) => !itemUids.includes(item.uid),
		[
			itemUids,
		],
	);
	const includeResourceFn = useCallback(
		(resource: ProjectResourceSchema.Type) => !resourceUids.includes(resource.uid),
		[
			resourceUids,
		],
	);
	const addItemFn = useCallback(
		(itemUid: string) => {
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
		(resourceUid: string) => {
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
