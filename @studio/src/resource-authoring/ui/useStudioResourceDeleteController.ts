import { useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { readStudioResourceListTargetFn } from "~studio/resource-authoring/fn/readStudioResourceListTargetFn";
import { deleteStudioResourceFx } from "~studio/resource-authoring/fx/deleteStudioResourceFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioResourceDeleteController {
	export interface Props {
		readonly resourceUid: IdSchema.Type;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}
	export interface Output {
		/** Saved project uses of the resource UID, including wrongly typed references. */
		readonly usages: ReadonlyArray<readGameResourceUsagesFn.Usage>;
		/** The open confirmation; `force` is an Audio deletion that also removes its assignments. */
		readonly confirming: "safe" | "force" | null;
		readonly deleting: boolean;
		readonly error: unknown;
		/** Why the open confirmation can no longer be confirmed after a newer publication. */
		readonly refusal: string | undefined;
		readonly openFn: () => void;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
	}
}

const readDeleteRouteFn = (
	type: useStudioResourceDeleteController.Props["type"],
	projectId: string,
	resourceUid: IdSchema.Type,
): useRouteVisit.Route => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				path: "/studio/$projectId/visual/$visualType/$resourceUid/detail/$sectionId",
				params: {
					projectId,
					visualType: type,
					resourceUid,
					sectionId: "delete",
				},
			};
		case "music":
		case "sfx":
			return {
				path: "/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
				params: {
					projectId,
					audioType: type,
					resourceUid,
					sectionId: "delete",
				},
			};
		default:
			return type satisfies never;
	}
};

/**
 * Confirms one resource deletion; accepted persistence survives its detail's retired continuation.
 * Any use blocks an Artwork or Image deletion, while an Audio deletion also removes its assignments.
 */
export const useStudioResourceDeleteController = ({
	resourceUid,
	type,
}: useStudioResourceDeleteController.Props): useStudioResourceDeleteController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const usages = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid,
			),
		[
			project.config,
			resourceUid,
		],
	);
	const canDelete = type === "music" || type === "sfx" || usages.length === 0;
	const [state, setStateFn] = useState<{
		readonly confirming: "safe" | "force" | null;
		readonly result: AsyncResult.AsyncResult<void, unknown>;
	}>({
		confirming: null,
		result: AsyncResult.initial(),
	});
	// A safe confirmation admitted no use; any use published since then refuses it.
	const refusal =
		state.confirming === "safe" && usages.length > 0
			? `Another change now uses this ${type === "music" || type === "sfx" ? "audio" : type}. Cancel and review its uses.`
			: undefined;
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: readDeleteRouteFn(type, project.projectId, resourceUid),
	});
	const owner = useMemo(
		() => ({}),
		[
			project.projectId,
			resourceUid,
			type,
		],
	);
	const { returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn: ownsVisitFn,
	});
	const openFn = () => {
		if (!ownsVisitFn() || !canDelete || state.confirming !== null) return;
		setStateFn({
			confirming: usages.length === 0 ? "safe" : "force",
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
			deleteStudioResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid,
				onDeletedFn: () =>
					returnFn(
						router.buildLocation(
							readStudioResourceListTargetFn(type, project.projectId),
						),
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
			console.error("Retired resource deletion failed.", exit.cause);
	};
	return {
		usages,
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		refusal,
		openFn,
		cancelFn,
		confirmFn,
	};
};
