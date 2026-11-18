import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";

export const readEngineErrorCodeFn = (error: EngineErrorSchema.Type) =>
	Array.isArray(error) ? error[0] : error.code;
