import { Context, Layer } from "effect";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";

export const LocalLayer = (backend: StudioLocalBackend) =>
	Layer.succeedContext(
		Context.make(StudioLocalBackend, backend).pipe(
			Context.add(ProjectBackend, backend.projectBackend),
			Context.add(StudioMcpBackend, backend.mcpBackend),
		),
	);
