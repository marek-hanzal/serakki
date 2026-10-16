import { z } from "zod";

const filesSchema = z.record(
	z.string().min(1),
	z.strictObject({
		source: z.string().min(1),
		sha256: z.string().regex(/^[a-f0-9]{64}$/),
		content_type: z.string().min(1),
	}),
);

export const WebDeploymentSchema = z.strictObject({
	environment: z
		.string()
		.regex(/^[a-z][a-z0-9-]*$/)
		.refine((value) => value !== "default"),
	files: z.strictObject({
		application: filesSchema,
		website: filesSchema,
		public: filesSchema,
		premium: filesSchema,
		community: filesSchema,
	}),
	programs: z.strictObject({
		api: filesSchema.valueType,
		migration: filesSchema.valueType,
	}),
	projects: z.record(
		z.string().min(1),
		z.strictObject({
			target: z.enum([
				"public",
				"premium",
				"community",
			]),
			prefix: z.string().min(1),
			keep: z.array(z.string()),
		}),
	),
});

export type WebDeploymentSchema = typeof WebDeploymentSchema;
export namespace WebDeploymentSchema {
	export type Type = z.infer<WebDeploymentSchema>;
}
