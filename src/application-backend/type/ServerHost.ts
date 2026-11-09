import type { LocalBackend } from "~/application-backend/service/LocalBackend";

/** Native startup and retirement retain host identity while the backend is unavailable. */
export interface ServerHost {
	readonly type: "local";
	readonly local: LocalBackend | undefined;
}
