import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";
import type { SectionId } from "~studio/item-authoring/type/SectionId";

export namespace useItemFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly item: ItemSchema.Type;
		readonly isNew: boolean;
		readonly sectionId: SectionId;
		readonly seed: ItemFormSeed;
		readonly selection: FormSelection;
	}

	export interface Output {
		readonly listLocation: ParsedLocation;
		/** Where an accepted Save or Discard returns: the View of the same section and the selection it reads. */
		readonly detailLocation: ParsedLocation;
		readonly openInvalidSectionFn: (
			sectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
			conditionUid?: number,
		) => Promise<void>;
		readonly discardFn: () => Promise<void>;
	}
}

/** The View keeps only the selection it reads; Interval, Production and Interaction keys stay with the form. */
const readDetailSearchFn = ({
	ruleSetUid,
	conditionUid,
	counterUid,
}: FormSelection): ItemDetailSearch => ({
	ruleSetUid,
	conditionUid,
	counterUid,
});

/** Owns form destinations and waits for the shared leave decision before discarding navigation. */
export const useItemFormNavigation = ({
	projectId,
	item,
	isNew,
	sectionId,
	seed,
	selection,
}: useItemFormNavigation.Props): useItemFormNavigation.Output => {
	const itemUid = item.uid;
	const router = useRouter();
	const navigation = useStudioFormNavigation({
		projectId,
		// Canonical acknowledgement changes isNew without replacing this routed form visit.
		identity: `item:${itemUid}:${sectionId}`,
	});
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				to: "/studio/$projectId/items/list",
				params: {
					projectId,
				},
			}),
			detail: router.buildLocation({
				to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
				params: {
					projectId,
					itemUid,
					sectionId,
				},
				search: readDetailSearchFn(selection),
			}),
		}),
		[
			router,
			projectId,
			itemUid,
			sectionId,
			selection,
		],
	);
	const openInvalidSectionFn = useCallback(
		(
			nextSectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
			invalidConditionUid?: number,
		) =>
			navigation.navigateFn(
				router.buildLocation({
					to: "/studio/$projectId/items/$itemUid/form/$sectionId",
					params: {
						projectId,
						itemUid,
						sectionId: nextSectionId,
					},
					search: {
						...seed,
						conditionUid: invalidConditionUid,
						interaction:
							(nextSectionId === "apply" || nextSectionId === "receive") &&
							typeof path[1] === "number"
								? path[1]
								: undefined,
					},
				}),
			),
		[
			itemUid,
			router,
			navigation,
			projectId,
			seed,
		],
	);
	const discardFn = useCallback(
		() => navigation.discardFn(isNew ? locations.list : locations.detail),
		[
			isNew,
			navigation,
			locations,
		],
	);
	return {
		listLocation: locations.list,
		detailLocation: locations.detail,
		openInvalidSectionFn,
		discardFn,
	};
};
