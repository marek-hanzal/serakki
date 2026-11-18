import { z } from "zod";

export const WebDeploymentSchema = z.strictObject({
	environment: z
		.string()
		.regex(/^[a-z][a-z0-9-]*$/)
		.refine((value) => value !== "default"),
	files: z.record(
		z.string().min(1),
		z.strictObject({
			source: z.string().min(1),
			sha256: z.string().regex(/^[a-f0-9]{64}$/),
			content_type: z.string().min(1),
		}),
	),
});

export type WebDeploymentSchema = typeof WebDeploymentSchema;
export namespace WebDeploymentSchema {
	export type Type = z.infer<WebDeploymentSchema>;
}
