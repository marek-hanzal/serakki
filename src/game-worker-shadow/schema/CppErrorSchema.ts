import { z } from "zod";
import { CppErrorCode } from "~/game-worker-shadow/constant/CppErrorCode";

/** Numeric C++ errors retain flat deciding references after binary-value admission. */
export const CppErrorSchema = z
	.object({
		code: z.literal(Object.values(CppErrorCode)),
		message: z.never().optional(),
		domainTag: z.never().optional(),
		domainData: z.never().optional(),
	})
	.catchall(z.unknown());

export type CppErrorSchema = typeof CppErrorSchema;
export namespace CppErrorSchema {
	export type Type = z.infer<CppErrorSchema>;
}
