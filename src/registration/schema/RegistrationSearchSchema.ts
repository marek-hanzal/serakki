import { z } from "zod";

export const RegistrationSearchSchema = z.object({
	complete: z.literal(1).optional().catch(undefined),
	error: z.string().optional().catch(undefined),
});
export type RegistrationSearchSchema = typeof RegistrationSearchSchema;
export namespace RegistrationSearchSchema {
	export type Type = z.infer<RegistrationSearchSchema>;
}
