import { Context } from "effect";
import { type BackendClient } from "~/application-backend/type/BackendClient";
import { type AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
/** Request identity is provided per execution, never installed as process state. */
export interface BackendRequest {
	readonly request: Request;
	readonly clientId: string;
	readonly clientGeneration: string | undefined;
	readonly client: BackendClient | undefined;
	readonly user: AuthenticatedUserSchema.Type | undefined;
	readonly isClientActiveFn: () => boolean;
}

export const BackendRequest = Context.Service<BackendRequest>("BackendRequest");
