import type { StudioMcpRequestSchema } from "~studio/authoring-mcp/schema/StudioMcpRequestSchema";
import type { StudioMcpResultSchema } from "~studio/authoring-mcp/schema/StudioMcpResultSchema";

/** The client executes a command once and reports its exact request identity. */
export interface StudioMcpRequestTransport {
	readonly onRequestFn: (
		listenerFn: (request: StudioMcpRequestSchema.Type) => void,
	) => () => void;
	readonly onRequestCancelFn: (listenerFn: (id: string) => void) => () => void;
	readonly respondRequestFn: (response: {
		readonly id: string;
		readonly result?: StudioMcpResultSchema.Type;
	}) => void;
}
