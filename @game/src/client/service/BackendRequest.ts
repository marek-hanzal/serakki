import { Context } from "effect";
/** Request identity is provided per execution, never installed as process state. */
export interface BackendRequest {
	readonly clientId: string;
	readonly isClientActiveFn: () => boolean;
}

export const BackendRequest = Context.Service<BackendRequest>("BackendRequest");
