import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";

/** Admits the same host metadata projection for catalog listings and loaded packages. */
export const readSerapackDescriptorFn = (
	file: SerapackStorage.FilesystemFile,
): SerapackDescriptor | undefined => {
	const version = GameVersionSchema.safeParse(file.version);
	const serakki = SerakkiVersionSchema.safeParse(file.serakki);
	if (!version.success || !serakki.success) return undefined;
	return {
		packageId: file.packageId,
		contentHash: file.contentHash,
		title: file.title,
		runtime: file.runtime,
		...(file.iconUrl === undefined
			? {}
			: {
					iconUrl: file.iconUrl,
				}),
		version: version.data,
		serakki: serakki.data,
		projectRevision: file.projectRevision,
		provenance: file.provenance,
		source: file.source,
		overridesBundled: file.overridesBundled,
		isDefault: file.isDefault,
		filename: file.filename,
	};
};
