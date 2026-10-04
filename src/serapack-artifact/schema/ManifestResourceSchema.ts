import { z } from "zod";

import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const ManifestResourceSchema = z
	.object({
		uid: IdSchema.describe("The stable resource identifier."),
		type: ResourceTypeSchema.describe("The semantic resource kind."),
		length: NonNegativeIntegerSchema.describe("The resource payload size in bytes."),
		metadata: ResourceMetadataSchema.describe("The paired source resource sidecar."),
	})
	.strict()
	.meta({
		id: "ManifestResourceSchema",
		description: "The manifest metadata for one embedded binary resource.",
	});

export type ManifestResourceSchema = typeof ManifestResourceSchema;

export namespace ManifestResourceSchema {
	export type Type = z.infer<ManifestResourceSchema>;
}
