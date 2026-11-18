import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioMcp } from "~/authoring-mcp/service/StudioMcp";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { StudioWorkspaceRoutes } from "~/authoring-shell/constant/StudioWorkspaceRoutes";

/** Navigation and shortcuts use the same actual session capabilities. */
export const useStudioAvailableWorkspaces = () => {
	const mcp = RendererRuntime.runSync(Effect.serviceOption(StudioMcp));
	const build = RendererRuntime.runSync(Effect.serviceOption(StudioBuildRepository));
	return StudioWorkspaceRoutes.filter(
		({ id }) =>
			(id !== "mcp" || Option.isSome(mcp)) && (id !== "build" || Option.isSome(build)),
	);
};
