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
		readonly confirming: boolean;
		readonly deleting: boolean;
		readonly error: unknown;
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
			return {
				path: "/studio/$projectId/artwork/$resourceUid/detail/delete",
				params: {
					projectId,
					resourceUid,
				},
			};
		case "image":
			return {
				path: "/studio/$projectId/images/$resourceUid/detail/delete",
				params: {
					projectId,
					resourceUid,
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
		readonly confirming: boolean;
		readonly result: AsyncResult.AsyncResult<void, unknown>;
	}>({
		confirming: false,
		result: AsyncResult.initial(),
	});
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
		if (!ownsVisitFn() || !canDelete || state.confirming) return;
		setStateFn({
			confirming: true,
			result: AsyncResult.initial(),
		});
	};
	const cancelFn = () => {
		if (!ownsVisitFn() || state.result.waiting) return;
		setStateFn({
			confirming: false,
			result: AsyncResult.initial(),
		});
	};
	const confirmFn = async () => {
		if (!ownsVisitFn() || !canDelete || !state.confirming || state.result.waiting) return;
		setStateFn({
			confirming: true,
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
		if (ownsVisitFn())
			setStateFn({
				confirming: true,
				result: AsyncResult.fromExit(exit),
			});
		else if (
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
		openFn,
		cancelFn,
		confirmFn,
	};
};
