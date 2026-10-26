import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";

/** Admits the same host metadata projection for catalog listings and loaded packages. */
export const readGameDirectoryDescriptorFn = (
	file: GameDirectoryFileSchema.Type,
): GameDirectoryDescriptor | undefined => {
	const version = GameVersionSchema.safeParse(file.version);
	const serakki = SerakkiVersionSchema.safeParse(file.serakki);
	if (!version.success || !serakki.success) return undefined;
	return {
		packageId: file.packageId,
		contentHash: file.contentHash,
		title: file.title,
		...(file.titleTranslations === undefined
			? {}
			: {
					titleTranslations: file.titleTranslations,
				}),
		...(file.iconUrl === undefined
			? {}
			: {
					iconUrl: file.iconUrl,
				}),
		version: version.data,
		serakki: serakki.data,
		projectRevision: file.projectRevision,
		source: file.source,
		overridesBundled: file.overridesBundled,
		isDefault: file.isDefault,
		filename: file.filename,
	};
};
