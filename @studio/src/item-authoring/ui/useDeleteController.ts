import { useMemo } from "react";
import { useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { deleteStudioItemFx } from "~studio/item-authoring/fx/deleteStudioItemFx";
import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { useStudioDeleteConfirmation } from "~studio/authoring-shell/ui/useStudioDeleteConfirmation";

export namespace useDeleteController {
	export interface Props {
		readonly item: ItemSchema.Type;
	}

	export interface Output extends useStudioDeleteConfirmation.Output<"safe" | "force"> {
		readonly blockers: ReadonlyArray<readDeleteBlockersFn.Blocker>;
		/** What force delete also removes; absent while a protected reference forbids it. */
		readonly forceImpact: readonly string[] | undefined;
		readonly project: ProjectPayloadSchema.Type;
	}
}

/** Owns one exact Item confirmation; admitted persistence keeps its Effect-owned settlement. */
export const useDeleteController = ({
	item,
}: useDeleteController.Props): useDeleteController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: {
			path: "/studio/$projectId/items/$itemUid/detail/$sectionId",
			params: {
				projectId: project.projectId,
				itemUid: item.uid,
				sectionId: "delete",
			},
		},
	});
	const owner = useMemo(
		() => ({}),
		[
			project.projectId,
			item.uid,
		],
	);
	const { returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn: ownsVisitFn,
	});
	const blockers = useMemo(
		() =>
			readDeleteBlockersFn({
				config: project.config,
				itemUid: item.uid,
			}),
		[
			item.uid,
			project.config,
		],
	);
	const forceImpact = useMemo(
		() =>
			RendererRuntime.runSync(
				forceDeleteFx({
					config: project.config,
					itemUid: item.uid,
				}).pipe(
					Effect.map(({ impact }) => impact),
					Effect.catchTag("StudioProjectRepositoryError", () =>
						Effect.succeed(undefined),
					),
				),
			),
		[
			item.uid,
			project.config,
		],
	);
	const confirmation = useStudioDeleteConfirmation<"safe" | "force">({
		ownsVisitFn,
		label: "Item",
		refusalFn: (confirming) => {
			switch (confirming) {
				case "safe":
					return blockers.length === 0
						? undefined
						: "Another change now uses this Item. Cancel and review its uses.";
				case "force":
					return forceImpact === undefined
						? "Another change added a reference inside a Rule. Force delete is unavailable."
						: undefined;
				default:
					return confirming satisfies never;
			}
		},
		deleteFx: (confirming) =>
			deleteStudioItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				itemUid: item.uid,
				force: confirming === "force",
				onDeletedFn: () =>
					returnFn(
						router.buildLocation({
							to: "/studio/$projectId/items/list",
							params: {
								projectId: project.projectId,
							},
						}),
						true,
					),
			}),
	});
	return {
		confirming: confirmation.confirming,
		deleting: confirmation.deleting,
		error: confirmation.error,
		refusal: confirmation.refusal,
		openFn: confirmation.openFn,
		cancelFn: confirmation.cancelFn,
		confirmFn: confirmation.confirmFn,
		blockers,
		forceImpact,
		project,
	};
};
