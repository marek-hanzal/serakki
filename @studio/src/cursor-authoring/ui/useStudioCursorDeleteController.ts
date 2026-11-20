import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useMemo } from "react";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioCursorDeleteController {
	export interface Props {
		readonly cursorId: CursorSlotEnumSchema.Type;
	}
	export interface Output {
		readonly assigned: boolean;
		readonly pending: boolean;
		readonly error?: unknown;
		readonly clearFn: () => Promise<void>;
	}
}

/** Removes only the cursor override under project CAS; no resource deletion is involved. */
export const useStudioCursorDeleteController = ({
	cursorId,
}: useStudioCursorDeleteController.Props): useStudioCursorDeleteController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const registry = use(RegistryContext);
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `cursor-delete:${cursorId}`,
	});
	const commandAtom = useMemo(
		() => RendererCommandRuntime.fn(saveProjectConfigFx).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
			cursorId,
		],
	);
	const result = useAtomValue(commandAtom);
	const saveConfigFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const assigned = project.config.cursors[cursorId] !== undefined;
	return {
		assigned,
		pending: result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		clearFn: async () => {
			if (!assigned || !canActFn() || registry.get(commandAtom).waiting) return;
			const cursors = {
				...project.config.cursors,
			};
			delete cursors[cursorId];
			try {
				await saveConfigFn({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						cursors,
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
