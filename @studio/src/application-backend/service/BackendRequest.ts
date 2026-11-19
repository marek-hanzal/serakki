import { Context } from "effect";
import { type BackendClient } from "~studio/application-backend/type/BackendClient";
/** Request identity is provided per execution, never installed as process state. */
export interface BackendRequest {
	readonly request: Request;
	readonly clientId: string;
	readonly clientGeneration: string | undefined;
	readonly client: BackendClient | undefined;
	readonly isClientActiveFn: () => boolean;
}

export const BackendRequest = Context.Service<BackendRequest>("studio/BackendRequest");
