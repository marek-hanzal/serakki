import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { EditorWorkspaceRoutes } from "~/authoring-shell/constant/EditorWorkspaceRoutes";

/** Navigation and shortcuts use the same actual session capabilities. */
export const useEditorAvailableWorkspaces = () => {
	const mcp = RendererRuntime.runSync(Effect.serviceOption(EditorMcp));
	const build = RendererRuntime.runSync(Effect.serviceOption(EditorBuildRepository));
	return EditorWorkspaceRoutes.filter(
		({ id }) =>
			(id !== "mcp" || Option.isSome(mcp)) && (id !== "build" || Option.isSome(build)),
	);
};
