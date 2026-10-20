import { Context } from "effect";
import type { BackendClient } from "~/application-backend/type/BackendClient";
import type { createEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import type { createEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createEditorMcpOwnershipFx";
export interface EditorMcpBackend {
	readonly ownership: createEditorMcpOwnershipFx.Output;
	readonly bridge: createEditorMcpRequestBridgeFx.Output;
	readonly setContextFn: (client: BackendClient, projectId: string) => void;
	readonly clearContextFn: (client: BackendClient, projectId: string) => void;
}
export const EditorMcpBackend = Context.Service<EditorMcpBackend>("EditorMcpBackend");
