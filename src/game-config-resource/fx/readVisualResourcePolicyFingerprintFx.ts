import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";

/** Exact conversion owners, independent of unrelated application code and host paths. */
export const readVisualResourcePolicyFingerprintFx = (sourceDirectory: string) =>
	Effect.tryPromise({
		try: async () => {
			const hash = createHash("sha256");
			for (const file of [
				"fx/resizeVisualResourceFileFx.ts",
				"fx/writeCachedVisualResourceFx.ts",
				"constant/ArtworkLimits.ts",
			]) {
				hash.update(file)
					.update("\0")
					.update(await readFile(join(sourceDirectory, file)))
					.update("\0");
			}
			return hash.digest("hex");
		},
		catch: (cause) => cause,
	});
