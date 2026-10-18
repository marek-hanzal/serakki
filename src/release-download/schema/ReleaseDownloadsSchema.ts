import { z } from "zod";

export const ReleaseDownloadSchema = z.strictObject({
	id: z.number().int().positive(),
	name: z
		.string()
		.regex(
			/^serakki-(mini-)?(linux-(arm64|x64)\.AppImage|macos-arm64\.(dmg|zip)|windows-x64\.(exe|zip))$/,
		),
	sha256: z.string().regex(/^[a-f0-9]{64}$/),
	size: z.number().int().positive(),
});
export type ReleaseDownloadSchema = typeof ReleaseDownloadSchema;
export namespace ReleaseDownloadSchema {
	export type Type = z.infer<ReleaseDownloadSchema>;
}

export const ReleaseDownloadsSchema = z.strictObject({
	public: z.array(ReleaseDownloadSchema),
	premium: z.array(ReleaseDownloadSchema),
});
export type ReleaseDownloadsSchema = typeof ReleaseDownloadsSchema;
export namespace ReleaseDownloadsSchema {
	export type Type = z.infer<ReleaseDownloadsSchema>;
}
