import { z } from "zod";
import { SerakkiBuildSchema } from "~/application-build/schema/SerakkiBuildSchema";
import { PackChannelSchema } from "~/pack-catalog/schema/PackChannelSchema";
import { WebDeploymentSchema } from "./WebDeploymentSchema";

const originSchema = z.url().refine((value) => {
	const url = new URL(value);
	return (
		[
			"https:",
			"http:",
		].includes(url.protocol) && url.origin === value
	);
}, "Expected an HTTP origin without paths or credentials.");

export const WebBuildInputSchema = z.strictObject({
	environment: WebDeploymentSchema.shape.environment,
	mode: SerakkiBuildSchema.shape.mode,
	prepared: z.record(z.string().min(1), z.string().min(1)).optional(),
	origins: z.strictObject({
		site: originSchema,
		cdn: originSchema,
		public: originSchema,
		premium: originSchema,
		community: originSchema,
	}),
	sources: z
		.array(
			z.strictObject({
				input: z.string().min(1),
				channel: PackChannelSchema.shape.channel,
			}),
		)
		.min(1),
});

export type WebBuildInputSchema = typeof WebBuildInputSchema;
export namespace WebBuildInputSchema {
	export type Type = z.infer<WebBuildInputSchema>;
}
