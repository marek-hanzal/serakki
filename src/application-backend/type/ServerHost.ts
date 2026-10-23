import type { CloudHost } from "~/application-backend/type/CloudHost";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";

/** Native startup and retirement remain native even without an installed backend. */
export type ServerHost =
	| {
			readonly type: "local";
			readonly local: LocalBackend | undefined;
	  }
	| {
			readonly type: "cloud";
			readonly cloudHost: CloudHost;
	  };
