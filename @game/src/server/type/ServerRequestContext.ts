/** Each application registers this context with its own backend for srvx and Start in its router-register. */
export interface ServerRequestContext<Local> {
	/** Native startup and retirement retain host identity while the backend is unavailable. */
	readonly serverHost?: {
		readonly local: Local | undefined;
	};
}
