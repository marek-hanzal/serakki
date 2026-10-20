import { Layer } from "effect";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { ApplicationDataLayer } from "~/application-backend/layer/ApplicationDataLayer";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
export const LocalLayer = (backend: LocalBackend) =>
	Layer.mergeAll(
		ApplicationDataLayer(backend.backend),
		Layer.succeed(LocalBackend, backend),
		Layer.succeed(ProjectBackend, backend.projectBackend),
		Layer.succeed(EditorMcpBackend, backend.mcpBackend),
	);
