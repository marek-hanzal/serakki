import { z } from "zod";
import { ReleaseDownloadSchema } from "~/release-download/schema/ReleaseDownloadSchema";
export const ReleaseDownloadsSchema = z.strictObject({
	public: z.array(ReleaseDownloadSchema),
	premium: z.array(ReleaseDownloadSchema),
});

export type ReleaseDownloadsSchema = typeof ReleaseDownloadsSchema;

export namespace ReleaseDownloadsSchema {
	export type Type = z.infer<ReleaseDownloadsSchema>;
}
