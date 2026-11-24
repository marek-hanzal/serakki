import { useMemo } from "react";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use } from "react";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { optimizeStudioVisualFx } from "~studio/resource-authoring/fx/optimizeStudioVisualFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioVisualOverviewController {
	export interface Props {
		readonly resourceUid: number;
		readonly version: string;
	}

	export interface Output {
		readonly optimizeAvailable: boolean;
		readonly optimizing: boolean;
		readonly optimizeError: unknown;
		readonly optimizeFn: () => void;
	}
}

/** Preview regeneration uses the existing repository command and its accepted-write lifetime. */
export const useStudioVisualOverviewController = ({
	resourceUid,
	version,
}: useStudioVisualOverviewController.Props): useStudioVisualOverviewController.Output => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const registry = use(RegistryContext);
	const optimizeAvailable =
		RendererRuntime.runSync(ProjectRepository).optimizeResourceFx !== undefined;
	const optimizeAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(expectedVersion: string) =>
					optimizeStudioVisualFx({
						projectId: project.projectId,
						resourceUid,
						expectedVersion,
					}),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
			resourceUid,
			version,
		],
	);
	const result = useAtomValue(optimizeAtom);
	const runOptimizeFn = useAtomSet(optimizeAtom);
	return {
		optimizeAvailable,
		optimizing: result.waiting,
		optimizeError: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		optimizeFn: () => {
			if (
				!optimizeAvailable ||
				!navigation.canNavigateFn() ||
				registry.get(optimizeAtom).waiting
			)
				return;
			runOptimizeFn(version);
		},
	};
};
