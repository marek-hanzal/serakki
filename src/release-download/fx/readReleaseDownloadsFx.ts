import { Effect } from "effect";
import { z } from "zod";
import { ReleaseDownloadsSchema } from "../schema/ReleaseDownloadsSchema";

// External GitHub responses deliberately admit unrelated API metadata.
const releaseSchema = z.object({
	draft: z.literal(false),
	prerelease: z.literal(false),
	assets: z.array(
		z.object({
			id: z.number().int().positive(),
			name: z.string(),
			state: z.literal("uploaded"),
			digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
			size: z.number().int().positive(),
		}),
	),
});

/** Resolve latest once during plan. Apply consumes only these pinned asset identities. */
export const readReleaseDownloadsFx = (props: {
	readonly token: string;
	readonly names: {
		readonly public: readonly string[];
		readonly premium: readonly string[];
	};
}) =>
	Effect.tryPromise(async (signal) => {
		const response = await fetch(
			"https://api.github.com/repos/marek-hanzal/serakki/releases/latest",
			{
				headers: {
					Authorization: `Bearer ${props.token}`,
					Accept: "application/vnd.github+json",
				},
				redirect: "error",
				signal,
			},
		);
		if (!response.ok) throw new Error(`GitHub latest release returned ${response.status}.`);
		const release = releaseSchema.parse(await response.json());
		const expected = [
			...props.names.public,
			...props.names.premium,
		];
		if (new Set(expected).size !== expected.length || release.assets.length !== expected.length)
			throw new Error("GitHub release does not contain the exact desktop installer matrix.");
		const files = Object.fromEntries(
			Object.entries(props.names).map(([channel, names]) => [
				channel,
				names.map((name) => {
					const matches = release.assets.filter((asset) => asset.name === name);
					const asset = matches[0];
					if (matches.length !== 1 || !asset)
						throw new Error(`Missing unique release installer ${name}.`);
					return {
						id: asset.id,
						name,
						sha256: asset.digest.slice(7),
						size: asset.size,
					};
				}),
			]),
		);
		return ReleaseDownloadsSchema.parse(files);
	});
