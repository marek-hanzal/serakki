import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SectionId } from "~/item-authoring/type/SectionId";

export namespace useItemFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly item: ItemSchema.Type;
		readonly isNew: boolean;
		readonly sectionId: SectionId;
		readonly interactionIndex?: number;
		readonly ruleSetUid?: string;
		readonly conditionUid?: string;
		readonly counterUid?: string;
		readonly counterBound?: "min" | "max";
		readonly reactionUid?: string;
		readonly influenceUid?: string;
		readonly productionUid?: string;
		readonly defaultTitle?: string;
		readonly create?: boolean;
		readonly resourceUid?: string;
	}

	export interface Output {
		readonly onInvalidSectionFn: (
			sectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
			conditionUid?: string,
		) => Promise<void>;
		readonly onSavedFn: (saved: ItemSchema.Type) => Promise<void>;
		readonly discardFn: (interactionUid?: string) => Promise<void>;
	}
}

/** Owns form destinations and waits for the shared leave decision before discarding navigation. */
export const useItemFormNavigation = ({
	projectId,
	item,
	isNew,
	sectionId,
	interactionIndex,
	ruleSetUid,
	conditionUid,
	counterUid,
	counterBound,
	reactionUid,
	influenceUid,
	productionUid,
	defaultTitle,
	create,
	resourceUid,
}: useItemFormNavigation.Props): useItemFormNavigation.Output => {
	const studioEntry = useStudioEntry();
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
			invalidConditionUid?: string,
		) =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./items/$itemUid/form/$sectionId",
					params: {
						projectId,
						itemUid,
						sectionId: nextSectionId,
					},
					search: {
						conditionUid: invalidConditionUid,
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
						...((nextSectionId === "apply" || nextSectionId === "receive") &&
						typeof path[1] === "number"
							? {
									interaction: path[1],
								}
							: {}),
					},
				}),
			),
		[
			studioEntry,
			defaultTitle,
			itemUid,
			create,
			router,
			navigation,
			projectId,
			resourceUid,
		],
	);
	const onSavedFn = useCallback(
		(saved: ItemSchema.Type) =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./items/$itemUid/detail/$sectionId",
					params: {
						projectId,
						itemUid: saved.uid,
						sectionId,
					},
					search: {
						ruleSetUid,
						conditionUid,
						counterUid,
						counterBound,
						reactionUid,
						influenceUid,
						productionUid,
						interaction: interactionIndex,
					},
				}),
				true,
			),
		[
			navigation,
			router,
			studioEntry,
			projectId,
			sectionId,
			interactionIndex,
			ruleSetUid,
			conditionUid,
			counterUid,
			counterBound,
			reactionUid,
			influenceUid,
			productionUid,
		],
	);
	const discardFn = useCallback(
		async (interactionUid?: string) => {
			if (isNew) {
				await navigation.discardFn(
					router.buildLocation({
						from: studioEntry,
						to: "./items/list",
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
			const interaction =
				savedInteractionIndex === undefined || savedInteractionIndex < 0
					? undefined
					: savedInteractionIndex;
			await navigation.discardFn(
				router.buildLocation({
					from: studioEntry,
					to: "./items/$itemUid/detail/$sectionId",
					params: {
						projectId,
						itemUid,
						sectionId,
					},
					search: {
						ruleSetUid,
						conditionUid,
						counterUid,
						counterBound,
						reactionUid,
						influenceUid,
						productionUid,
						interaction,
					},
				}),
			);
		},
		[
			studioEntry,
			itemUid,
			item.interactions,
			isNew,
			router,
			navigation,
			projectId,
			sectionId,
			ruleSetUid,
			conditionUid,
			counterUid,
			counterBound,
			reactionUid,
			influenceUid,
			productionUid,
		],
	);
	return {
		onInvalidSectionFn,
		onSavedFn,
		discardFn,
	};
};
