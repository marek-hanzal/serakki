/** Tool failure text. */
export const formatMcpErrorFn = (cause: unknown) => {
	if (cause instanceof Error) return cause.message;
	return String(cause);
};
