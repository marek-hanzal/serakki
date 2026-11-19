import type { StudioCommandRequestSchema } from "~studio/studio-command/schema/StudioCommandRequestSchema";
import type { StudioCommandResultSchema } from "~studio/studio-command/schema/StudioCommandResultSchema";

/** The client executes a command once and reports its exact request identity. */
export interface StudioCommandTransport {
	readonly onRequestFn: (
		listenerFn: (request: StudioCommandRequestSchema.Type) => void,
	) => () => void;
	readonly onRequestCancelFn: (listenerFn: (id: string) => void) => () => void;
	readonly respondRequestFn: (response: {
		readonly id: string;
		readonly result?: StudioCommandResultSchema.Type;
	}) => void;
}
