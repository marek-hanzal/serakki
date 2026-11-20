import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useMemo } from "react";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { optimizeItemsFx } from "~studio/item-authoring/fx/optimizeItemsFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useOptimizeItemsController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}

	export interface Output {
		readonly disabled: boolean;
		readonly pending: boolean;
		readonly count: number | undefined;
		readonly error: unknown;
		readonly optimizeFn: () => void;
	}
}

/** The list lends its current snapshot; admitted optimization owns its complete settlement. */
export const useOptimizeItemsController = ({
	project,
}: useOptimizeItemsController.Props): useOptimizeItemsController.Output => {
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "optimize-items",
	});
	const commandAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(source: ProjectPayloadSchema.Type) =>
					Effect.suspend(() =>
						canActFn() && registry.get(StudioProjectAtom(source.projectId)) === source
							? optimizeItemsFx({
									project: source,
								})
							: Effect.succeed(undefined),
					),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			canActFn,
			registry,
		],
	);
	const [result, runCommandFn] = useAtom(commandAtom);
	return {
		disabled: result.waiting || !navigation.enabled || project.config.itemById.size === 0,
		pending: result.waiting,
		count: AsyncResult.isSuccess(result) && !result.waiting ? result.value : undefined,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		optimizeFn: () => {
			if (
				!canActFn() ||
				registry.get(commandAtom).waiting ||
				registry.get(StudioProjectAtom(project.projectId)) !== project
			)
				return;
			runCommandFn(project);
		},
	};
};
