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
	environment: z.enum([
		"dev",
		"prod",
	]),
	files: z.strictObject({
		site: filesSchema,
		my: filesSchema,
		studio: filesSchema,
		game: filesSchema,
		public: filesSchema,
		premium: filesSchema,
		community: filesSchema,
	}),
	receipt: z.string().regex(/^publication-receipts\/[a-f0-9]{64}\.json$/),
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
