import { useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { deleteStudioItemFx } from "~studio/item-authoring/fx/deleteStudioItemFx";
import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import * as AsyncResult from "effect/reactivity/AsyncResult";

export namespace useDeleteController {
	export interface Props {
		readonly item: ItemSchema.Type;
	}

	export interface Output {
		readonly blockers: ReadonlyArray<readDeleteBlockersFn.Blocker>;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
		readonly confirming: "safe" | "force" | null;
		readonly deleting: boolean;
		readonly error: unknown;
		/** What force delete also removes; absent while a protected reference forbids it. */
		readonly forceImpact: readonly string[] | undefined;
		readonly openFn: (force: boolean) => void;
		readonly project: ProjectPayloadSchema.Type;
		/** Why the open confirmation can no longer be confirmed after a newer publication. */
		readonly refusal: string | undefined;
	}
}

/** Owns one exact Item confirmation; admitted persistence keeps its Effect-owned settlement. */
export const useDeleteController = ({
	item,
}: useDeleteController.Props): useDeleteController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const [state, setStateFn] = useState<{
		readonly confirming: "safe" | "force" | null;
		readonly result: AsyncResult.AsyncResult<void, unknown>;
	}>({
		confirming: null,
		result: AsyncResult.initial(),
	});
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
	const refusalFn = (confirming: "safe" | "force" | null) => {
		switch (confirming) {
			case null:
				return undefined;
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
	};
	const refusal = refusalFn(state.confirming);
	const openFn = (force: boolean) => {
		const confirming = force ? "force" : "safe";
		if (!ownsVisitFn() || state.confirming !== null || state.result.waiting) return;
		if (refusalFn(confirming) !== undefined) return;
		setStateFn({
			confirming,
			result: AsyncResult.initial(),
		});
	};
	const cancelFn = () => {
		if (!ownsVisitFn() || state.result.waiting) return;
		setStateFn({
			confirming: null,
			result: AsyncResult.initial(),
		});
	};
	const confirmFn = async () => {
		const { confirming } = state;
		if (!ownsVisitFn() || state.result.waiting) return;
		if (confirming === null || refusal !== undefined) return;
		setStateFn({
			confirming,
			result: AsyncResult.initial(true),
		});
		const exit = await RendererRuntime.runPromiseExit(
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
			}).pipe(Effect.asVoid),
		);
		if (ownsVisitFn()) {
			setStateFn({
				confirming,
				result: AsyncResult.fromExit(exit),
			});
			return;
		}
		// A retired visit, such as one a Refresh drained, closes its dialog instead of keeping it waiting.
		setStateFn({
			confirming: null,
			result: AsyncResult.initial(),
		});
		if (
			Exit.isFailure(exit) &&
			!Cause.hasInterruptsOnly(exit.cause) &&
			Option.isNone(readExactCauseFailureFn(exit.cause))
		)
			console.error("Retired Item deletion failed.", exit.cause);
	};
	return {
		blockers,
		forceImpact,
		project,
		refusal,
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		openFn,
		cancelFn,
		confirmFn,
	};
};
