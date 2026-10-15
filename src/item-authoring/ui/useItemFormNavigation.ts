import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SectionId } from "~/item-authoring/type/Section";

export namespace useItemFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly itemUid: string;
		readonly isNew: boolean;
		readonly sectionId: SectionId;
		readonly defaultTitle?: string;
		readonly create?: boolean;
		readonly resourceUid?: string;
	}

	export interface Output {
		readonly onInvalidSectionFn: (
			sectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
		) => Promise<void>;
		readonly onSavedFn: (saved: ItemSchema.Type) => void;
		readonly discardFn: () => Promise<void>;
	}
}

/** Owns form destinations and waits for the shared leave decision before discarding navigation. */
export const useItemFormNavigation = ({
	projectId,
	itemUid,
	isNew,
	sectionId,
	defaultTitle,
	create,
	resourceUid,
}: useItemFormNavigation.Props): useItemFormNavigation.Output => {
	const studioEntry = useStudioEntry();

	const navigateFn = useNavigate();
	const unsavedChanges = useEditorUnsavedChangesOwner();
	const onInvalidSectionFn = useCallback(
		(nextSectionId: SectionId, path: ReadonlyArray<PropertyKey>) =>
			navigateFn({
				from: studioEntry,
				to: "./editor/items/$itemUid/form/$sectionId",
				params: {
					projectId,
					itemUid,
					sectionId: nextSectionId,
				},
				search: {
					...(defaultTitle === undefined
						? {}
						: {
								defaultTitle,
							}),
					...(create === undefined
						? {}
						: {
								create,
							}),
					...(resourceUid === undefined
						? {}
						: {
								resourceUid,
							}),
					...(nextSectionId === "merges" && typeof path[1] === "number"
						? {
								merge: path[1],
							}
						: {}),
				},
			}),
		[
			studioEntry,
			defaultTitle,
			itemUid,
			create,
			navigateFn,
			projectId,
			resourceUid,
		],
	);
	const onSavedFn = useCallback(
		(saved: ItemSchema.Type) => {
			void navigateFn({
				from: studioEntry,
				to: "./editor/items/$itemUid/detail/$sectionId",
				params: {
					projectId,
					itemUid: saved.uid,
					sectionId,
				},
				replace: true,
			}).catch(() => undefined);
		},
		[
			studioEntry,
			navigateFn,
			projectId,
			sectionId,
		],
	);
	const discardFn = useCallback(async () => {
		if (!(await unsavedChanges.requestLeaveFn())) return;
		if (isNew) {
			await navigateFn({
				from: studioEntry,
				to: "./editor/items/list",
				params: {
					projectId,
				},
				replace: true,
			});
			return;
		}
		await navigateFn({
			from: studioEntry,
			to: "./editor/items/$itemUid/detail/$sectionId",
			params: {
				projectId,
				itemUid,
				sectionId,
			},
			replace: true,
		});
	}, [
		studioEntry,
		itemUid,
		isNew,
		navigateFn,
		projectId,
		sectionId,
		unsavedChanges,
	]);
	return {
		onInvalidSectionFn,
		onSavedFn,
		discardFn,
	};
};
