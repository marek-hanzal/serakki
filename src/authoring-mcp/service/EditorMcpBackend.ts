import { Context } from "effect";
import type { BackendClient } from "~/application-backend/service/BackendClients";
import type { EditorMcpRequestBridge } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
export interface EditorMcpBackend {
	readonly ownership: ServerOwnership;
	readonly bridge: EditorMcpRequestBridge;
	readonly setContextFn: (client: BackendClient, projectId: string) => void;
	readonly clearContextFn: (client: BackendClient, projectId: string) => void;
}
export const EditorMcpBackend = Context.Service<EditorMcpBackend>("EditorMcpBackend");
