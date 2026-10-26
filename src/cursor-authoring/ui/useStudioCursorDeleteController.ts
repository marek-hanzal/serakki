import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useMemo } from "react";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useStudioCursorDeleteController {
	export interface Output {
		readonly assigned: boolean;
		readonly pending: boolean;
		readonly error?: unknown;
		readonly clearFn: () => Promise<void>;
	}
}

/** Removes only the cursor override under project CAS; no resource deletion is involved. */
export const useStudioCursorDeleteController = (): useStudioCursorDeleteController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const registry = use(RegistryContext);
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "cursor-delete",
	});
	const commandAtom = useMemo(
		() => RendererCommandRuntime.fn(saveProjectConfigFx).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
		],
	);
	const result = useAtomValue(commandAtom);
	const saveConfigFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const assigned = project.config.cursors.default !== undefined;
	return {
		assigned,
		pending: result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		clearFn: async () => {
			if (!assigned || !canActFn() || registry.get(commandAtom).waiting) return;
			try {
				await saveConfigFn({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						cursors: {},
					},
				});
			} catch {
				// The command Atom retains typed failure or escalates a defect at render.
				return;
			}
			if (!canActFn()) return;
			await navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./cursors",
					params: {
						projectId: project.projectId,
					},
				}),
				true,
			);
		},
	};
};
