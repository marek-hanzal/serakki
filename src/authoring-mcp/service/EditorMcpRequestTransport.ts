import type { EditorMcpRequestSchema } from "~/authoring-mcp/schema/EditorMcpRequestSchema";
import type { EditorMcpResultSchema } from "~/authoring-mcp/schema/EditorMcpResultSchema";

/** The client executes a command once and reports its exact request identity. */
export interface EditorMcpRequestTransport {
	readonly onRequestFn: (
		listenerFn: (request: EditorMcpRequestSchema.Type) => void,
	) => () => void;
	readonly onRequestCancelFn: (listenerFn: (id: string) => void) => () => void;
	readonly respondRequestFn: (response: {
		readonly id: string;
		readonly result?: EditorMcpResultSchema.Type;
	}) => void;
}
