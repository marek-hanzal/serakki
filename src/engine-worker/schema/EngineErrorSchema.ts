import { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";

/** Numeric C++ errors retain flat deciding references after binary-value admission. */
export const EngineErrorSchema = z
	.object({
		code: z.literal(Object.values(EngineErrorCode)),
		message: z.never().optional(),
		domainTag: z.never().optional(),
		domainData: z.never().optional(),
	})
	.catchall(z.unknown());

export type EngineErrorSchema = typeof EngineErrorSchema;
export namespace EngineErrorSchema {
	export type Type = z.infer<EngineErrorSchema>;
}
