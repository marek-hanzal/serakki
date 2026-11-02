import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SectionId } from "~/item-authoring/type/SectionId";

export namespace useItemFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly itemUid: string;
		readonly isNew: boolean;
		readonly sectionId: SectionId;
		readonly ruleSetUid?: string;
		readonly conditionUid?: string;
		readonly counterUid?: string;
		readonly reactionUid?: string;
		readonly moveUid?: string;
		readonly influenceUid?: string;
		readonly defaultTitle?: string;
		readonly create?: boolean;
		readonly resourceUid?: string;
	}

	export interface Output {
		readonly onInvalidSectionFn: (
			sectionId: SectionId,
			path: ReadonlyArray<PropertyKey>,
		) => Promise<void>;
		readonly onSavedFn: (saved: ItemSchema.Type) => Promise<void>;
		readonly discardFn: () => Promise<void>;
	}
}

/** Owns form destinations and waits for the shared leave decision before discarding navigation. */
export const useItemFormNavigation = ({
	projectId,
	itemUid,
	isNew,
	sectionId,
	ruleSetUid,
	conditionUid,
	counterUid,
	reactionUid,
	moveUid,
	influenceUid,
	defaultTitle,
	create,
	resourceUid,
}: useItemFormNavigation.Props): useItemFormNavigation.Output => {
	const studioEntry = useStudioEntry();

	const router = useRouter();
	const navigation = useStudioFormNavigation({
		projectId,
		// Canonical acknowledgement changes isNew without replacing this routed form visit.
		identity: `item:${itemUid}:${sectionId}`,
	});
	const onInvalidSectionFn = useCallback(
		(nextSectionId: SectionId, path: ReadonlyArray<PropertyKey>) =>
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
						...(nextSectionId === "interactions" && typeof path[1] === "number"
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
						reactionUid,
						moveUid,
						influenceUid,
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
			ruleSetUid,
			conditionUid,
			counterUid,
			reactionUid,
			moveUid,
			influenceUid,
		],
	);
	const discardFn = useCallback(async () => {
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
					reactionUid,
					moveUid,
					influenceUid,
				},
			}),
		);
	}, [
		studioEntry,
		itemUid,
		isNew,
		router,
		navigation,
		projectId,
		sectionId,
		ruleSetUid,
		conditionUid,
		counterUid,
		reactionUid,
		moveUid,
		influenceUid,
	]);
	return {
		onInvalidSectionFn,
		onSavedFn,
		discardFn,
	};
};
