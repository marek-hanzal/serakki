import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { VersionSchema } from "~/game-version/schema/VersionSchema";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";

/** One admitted native Game directory descriptor. */
export const GameDirectoryFileSchema = z.strictObject({
	packageId: OpaqueIdSchema,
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

	version: VersionSchema,
	serakki: SerakkiVersionSchema,
});
export type GameDirectoryFileSchema = typeof GameDirectoryFileSchema;
export namespace GameDirectoryFileSchema {
	export type Type = z.infer<GameDirectoryFileSchema>;
}
