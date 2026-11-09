import { z } from "zod";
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
	origin: originSchema,
});

export type WebBuildInputSchema = typeof WebBuildInputSchema;
export namespace WebBuildInputSchema {
	export type Type = z.infer<WebBuildInputSchema>;
}
