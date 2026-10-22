import { RegistryContext } from "@effect/atom-react";
import { use } from "react";
import { useDirectorySaveController } from "~/browser/ui/useDirectorySaveController";
import { saveStudioBuildFx } from "~/studio-build/fx/saveStudioBuildFx";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useTranslator } from "~/translation/ui/useTranslator";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { Effect } from "effect";

export namespace useStudioBuildSaveController {
	export interface Props {
		readonly artifact?: StudioProjectBuildSchema.Type;
	}
	export interface Output {
		readonly saveArtifactFn: () => void;
		readonly saveError?: string;
		readonly savePending: boolean;
		readonly savePendingFn: () => boolean;
		readonly saveState: useDirectorySaveController.State;
		readonly cancelSaveFn: () => void;
		readonly closeSaveFn: () => void;
	}
}

/** Binds the shared directory saver to the exact mounted Build result. */
export const useStudioBuildSaveController = ({
	artifact,
}: useStudioBuildSaveController.Props): useStudioBuildSaveController.Output => {
	const registry = use(RegistryContext);
	const translator = useTranslator();
	const isCurrentFn = () => {
		if (artifact === undefined) return false;
		const current = registry.get(BuildCommandAtoms.build(artifact.projectId));
		const project = registry.get(StudioProjectAtom(artifact.projectId));
		return (
			AsyncResult.isSuccess(current) &&
			!current.waiting &&
			current.value.artifact === artifact &&
			project !== undefined &&
			project.revision === artifact.revision &&
			formatVersionFn(project.version) === artifact.version
		);
	};
	const saver = useDirectorySaveController({
		identity: artifact,
		canStartFn: isCurrentFn,
		failureMessage: translator.textFn("Couldn’t save your game. Try again."),
		saveFx: (request) =>
			artifact === undefined
				? Effect.fail(new Error("Build your game before saving."))
				: saveStudioBuildFx({
						...request,
						artifact,
						isCurrentFn,
					}),
	});
	return {
		saveArtifactFn: saver.saveFn,
		saveError: saver.state.type === "failure" ? saver.state.message : undefined,
		savePending: saver.state.type === "picking" || saver.state.type === "running",
		savePendingFn: saver.pendingFn,
		saveState: saver.state,
		cancelSaveFn: saver.cancelFn,
		closeSaveFn: saver.closeFn,
	};
};
