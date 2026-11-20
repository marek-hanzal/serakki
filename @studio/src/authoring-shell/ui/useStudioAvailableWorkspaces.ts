import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { StudioWorkspaceRoutes } from "~studio/authoring-shell/constant/StudioWorkspaceRoutes";

/** Navigation and shortcuts use the same actual session capabilities. */
export const useStudioAvailableWorkspaces = () => {
	const build = RendererRuntime.runSync(Effect.serviceOption(StudioBuildRepository));
	return StudioWorkspaceRoutes.filter(({ id }) => id !== "build" || Option.isSome(build));
};
