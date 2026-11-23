import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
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
		readonly onInvalidSectionFn: (
			sectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
			conditionUid?: number,
		) => Promise<void>;
		readonly onSavedFn: (saved: ItemSchema.Type) => Promise<void>;
		readonly discardFn: (interactionUid?: number) => Promise<void>;
	}
}

/** The View keeps the form's nested selection, except the form-only Outcome position. */
const readDetailSearchFn = (
	{ ruleSetUid, conditionUid, counterUid, intervalUid, productionUid }: FormSelection,
	interaction: number | undefined,
): ItemDetailSearch => ({
	ruleSetUid,
	conditionUid,
	counterUid,
	intervalUid,
	productionUid,
	interaction,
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
	const onInvalidSectionFn = useCallback(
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
	const onSavedFn = useCallback(
		(saved: ItemSchema.Type) =>
			navigation.navigateFn(
				router.buildLocation({
					to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
					params: {
						projectId,
						itemUid: saved.uid,
						sectionId,
					},
					search: readDetailSearchFn(selection, selection.interactionIndex),
				}),
				true,
			),
		[
			navigation,
			router,
			projectId,
			sectionId,
			selection,
		],
	);
	const discardFn = useCallback(
		async (interactionUid?: number) => {
			if (isNew) {
				await navigation.discardFn(
					router.buildLocation({
						to: "/studio/$projectId/items/list",
						params: {
							projectId,
						},
					}),
				);
				return;
			}
			const savedInteractionIndex = item.interactions?.findIndex(
				({ uid, on }) => uid === interactionUid && on === sectionId,
			);
			// A new or removed UID returns to the first saved entry of this direction.
			await navigation.discardFn(
				router.buildLocation({
					to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
					params: {
						projectId,
						itemUid,
						sectionId,
					},
					search: readDetailSearchFn(
						selection,
						savedInteractionIndex === undefined || savedInteractionIndex < 0
							? undefined
							: savedInteractionIndex,
					),
				}),
			);
		},
		[
			itemUid,
			item.interactions,
			isNew,
			router,
			navigation,
			projectId,
			sectionId,
			selection,
		],
	);
	return {
		onInvalidSectionFn,
		onSavedFn,
		discardFn,
	};
};
