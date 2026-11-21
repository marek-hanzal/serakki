import { Context } from "effect";
import type { BackendRequest } from "~/client/service/BackendRequest";
import type { BackendClient } from "~/client/type/BackendClient";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
/** Request identity is provided per execution, never installed as process state; Studio adds its connection generation. */
export interface StudioRequest extends BackendRequest {
	readonly request: Request;
	readonly clientGeneration: string | undefined;
	readonly client: BackendClient<StudioEventSchema.Type> | undefined;
}

export const StudioRequest = Context.Service<StudioRequest>("StudioRequest");
