import { z } from "zod";

export const MyCheckoutSearchSchema = z.object({
	checkout: z
		.enum([
			"complete",
			"cancelled",
		])
		.optional()
		.catch(undefined),
});
export type MyCheckoutSearchSchema = typeof MyCheckoutSearchSchema;
export namespace MyCheckoutSearchSchema {
	export type Type = z.infer<MyCheckoutSearchSchema>;
}
