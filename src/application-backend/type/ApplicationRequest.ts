import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { type CloudBackend } from "~/application-backend/service/CloudBackend";
import { type HostedAuth } from "~/authentication/type/HostedAuth";
import type { CloudHost } from "~/application-backend/type/CloudHost";
export type ApplicationRequest =
	| {
			readonly type: "local";
			readonly local: LocalBackend;
			readonly request: globalThis.Request;
	  }
	| {
			readonly type: "cloud";
			readonly cloud: CloudBackend;
			readonly cloudHost: CloudHost;
			readonly request: globalThis.Request;
			readonly session: HostedAuth.Session;
	  };
