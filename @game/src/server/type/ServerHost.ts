/** Native startup and retirement retain host identity while the backend is unavailable. */
export interface ServerHost<Local> {
	readonly local: Local | undefined;
}
