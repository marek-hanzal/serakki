import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { VersionSchema } from "~/game-version/schema/VersionSchema";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";

/** One admitted compiled Game directory's native or hosted descriptor. */
export const GameDirectoryFileSchema = z.strictObject({
	packageId: IdSchema,
	filename: z.string(),
	source: z.enum([
		"bundled",
		"user",
	]),
	/** Fixed bundled default directory slot, inherited by its user override. */
	isDefault: z.boolean().optional(),
	overridesBundled: z.boolean(),
	contentHash: z.string().regex(/^[a-f0-9]{64}$/),
	title: z.string(),
	titleTranslations: PackTitleTranslationsSchema.optional(),
	iconUrl: z.url().optional(),
	resourceAccess: BunnyDirectoryAccessSchema.optional(),
	version: VersionSchema,
	serakki: SerakkiVersionSchema,
	projectRevision: z.number().int().nonnegative(),
});
export type GameDirectoryFileSchema = typeof GameDirectoryFileSchema;
export namespace GameDirectoryFileSchema {
	export type Type = z.infer<GameDirectoryFileSchema>;
}
