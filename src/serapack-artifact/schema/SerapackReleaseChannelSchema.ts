import { z } from "zod";

/** A build trusts one complete external release channel, or none for unsigned local builds. */
export const SerapackReleaseChannelSchema = z
	.strictObject({
		issuer: z.url({
			protocol: /^https$/,
		}),
		workflow: z.url({
			protocol: /^https$/,
		}),
	})
	.nullable()
	.meta({
		id: "SerapackReleaseChannelSchema",
		description: "The external issuer and exact workflow identity trusted by this build.",
	});

export type SerapackReleaseChannelSchema = typeof SerapackReleaseChannelSchema;

export namespace SerapackReleaseChannelSchema {
	export type Type = z.infer<SerapackReleaseChannelSchema>;
}
