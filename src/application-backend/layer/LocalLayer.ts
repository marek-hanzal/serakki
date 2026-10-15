import { Effect, Layer } from "effect";
import { LocalBackend } from "~/application-backend/service/ApplicationBackend";
import { ApplicationDataLayer, type ApplicationServices } from "./ApplicationDataLayer";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";

const key = Symbol.for("serakki.application-backend.local");
export const installLocalBackendFx = (backend: LocalBackend) =>
	Effect.sync(() => {
		Reflect.set(globalThis, key, backend);
		return () => {
			if (Reflect.get(globalThis, key) === backend) Reflect.deleteProperty(globalThis, key);
		};
	});
export const readLocalBackendFx = Effect.sync((): LocalBackend | undefined =>
	Reflect.get(globalThis, key),
);
export type LocalServices = ApplicationServices | LocalBackend | ProjectBackend | EditorMcpBackend;
export const LocalLayer = (backend: LocalBackend) =>
	Layer.mergeAll(
		ApplicationDataLayer(backend.backend),
		Layer.succeed(LocalBackend, backend),
		Layer.succeed(ProjectBackend, backend.projectBackend),
		Layer.succeed(EditorMcpBackend, backend.mcpBackend),
	);
