// Only deployment processes import these operations; neither enters the application bundle.
import { register } from "tsx/esm/api";
register();
const { Effect } = await import("effect");
const { readFileSync } = await import("node:fs");
const { z } = await import("zod");
const { readReleaseDownloadsFx } = await import(
	"../src/release-download/fx/readReleaseDownloadsFx.ts"
);
const { syncReleaseDownloadsFx } = await import(
	"../src/release-download/fx/syncReleaseDownloadsFx.ts"
);
const { ReleaseDownloadSchema } = await import(
	"../src/release-download/schema/ReleaseDownloadsSchema.ts"
);

const token = z.string().min(1).parse(process.env.GH_TOKEN);
if (process.env.SERAKKI_DOWNLOAD_FILES) {
	const files = z
		.array(ReleaseDownloadSchema)
		.parse(JSON.parse(process.env.SERAKKI_DOWNLOAD_FILES));
	const storage = z
		.url({
			protocol: /^https$/,
		})
		.parse(process.env.SERAKKI_DOWNLOAD_STORAGE);
	const key = z.string().min(1).parse(process.env.SERAKKI_DOWNLOAD_KEY);
	await Effect.runPromise(
		syncReleaseDownloadsFx({
			files,
			token,
			storage,
			key,
		}),
	);
} else {
	const names = z
		.strictObject({
			public: z.array(z.string()),
			premium: z.array(z.string()),
		})
		.parse(JSON.parse(readFileSync(0, "utf8")));
	process.stdout.write(
		JSON.stringify(
			await Effect.runPromise(
				readReleaseDownloadsFx({
					names,
					token,
				}),
			),
		),
	);
}
