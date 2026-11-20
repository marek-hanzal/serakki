import { GraphQueryError } from "~studio/graph/error/GraphQueryError";

/** Tool failure text; graph query failures lead with their reason code. */
export const formatMcpErrorFn = (cause: unknown) => {
	if (cause instanceof GraphQueryError) return `${cause.reason}: ${cause.message}`;
	if (cause instanceof Error) return cause.message;
	return String(cause);
};
