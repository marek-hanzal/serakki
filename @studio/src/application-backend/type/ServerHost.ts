import type { LocalBackend } from "~studio/application-backend/service/LocalBackend";

/** Native startup and retirement retain host identity while the backend is unavailable. */
export interface ServerHost {
	readonly local: LocalBackend | undefined;
}
