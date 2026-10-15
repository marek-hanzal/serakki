import { z } from "zod";

// Terraform also returns S3/CDN metadata; this boundary owns only static publishing.
const storageSchema = z.object({
	id: z.number().int().positive(),
	bucket: z.string().min(1),
	pullzone: z.number().int().positive(),
});

export const WebDeploymentSchema = z.strictObject({
	environment: z.enum([
		"dev",
		"prod",
	]),
	prefix: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
	outputDirectory: z.string().min(1),
	publicationFile: z.string().min(1),
	apiUrl: z.url().refine((value) => {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			!url.username &&
			!url.password &&
			!url.search &&
			!url.hash &&
			url.pathname === "/"
		);
	}, "The API must have an HTTPS origin URL."),
	storage: z.object({
		site: storageSchema,
		my: storageSchema,
		studio: storageSchema,
		game: storageSchema,
		pack: storageSchema,
	}),
});

export type WebDeploymentSchema = typeof WebDeploymentSchema;
export namespace WebDeploymentSchema {
	export type Type = z.infer<WebDeploymentSchema>;
}
