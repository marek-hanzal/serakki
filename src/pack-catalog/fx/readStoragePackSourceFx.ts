import type { S3Client } from "@aws-sdk/client-s3";
import { type Cause, Effect } from "effect";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import type { StoragePackCatalog } from "../service/StoragePackCatalog";
import { PackChannelSchema } from "../schema/PackChannelSchema";
import { PackCatalogError } from "../error/PackCatalogError";
import { readStoragePackObjectFx } from "./readStoragePackObjectFx";
import { readStorageGamePackFx } from "./readStorageGamePackFx";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";

export namespace readStoragePackSourceFx {
	export interface Props {
		readonly url: string;
		readonly s3: S3Client;
		readonly bucket: string;
		readonly readPrefixesFx: Effect.Effect<readonly string[], Cause.UnknownError>;
		readonly projects?: {
			readonly include?: readonly string[];
			readonly exclude?: readonly string[];
		};
	}
}

const decodeJsonFx = (bytes: Uint8Array) =>
	Effect.try(() =>
		JSON.parse(
			new TextDecoder("utf-8", {
				fatal: true,
			}).decode(bytes),
		),
	);

/** Reads current full packs once through the trusted, bounded native storage boundary. */
export const readStoragePackSourceFx = ({
	url,
	s3,
	bucket,
	readPrefixesFx,
	projects,
}: readStoragePackSourceFx.Props) =>
	Effect.gen(function* () {
		const base = yield* Effect.try(() => {
			const location = new URL(url);
			if (
				// biome-ignore lint/plugin/review-long-condition: The trusted CDN location must use an allowed scheme and carry no credentials, query or fragment before catalog reads.
				![
					"https:",
					"http:",
				].includes(location.protocol) ||
				location.username ||
				location.password ||
				location.search ||
				location.hash
			)
				throw new Error(
					"Catalog base must be an HTTP URL without credentials, query or fragment.",
				);
			location.pathname = `${location.pathname.replace(/\/+$/, "")}/`;
			return location;
		});
		const metadata = yield* measureCloudOperationFx(
			"bunny.s3.catalog",
			readStoragePackObjectFx(s3, bucket, "catalog.json", 16 * 1024),
		);
		if (metadata === undefined)
			return yield* Effect.fail(new Error("Channel metadata is missing."));
		const channel = yield* decodeJsonFx(metadata).pipe(
			Effect.flatMap((value) => Effect.try(() => PackChannelSchema.parse(value))),
		);
		const incompatible = readSerakkiVersionIncompatibilityFn("Pack catalog", channel.serakki);
		if (incompatible !== undefined) return yield* Effect.fail(incompatible);
		const prefixes = yield* measureCloudOperationFx("bunny.listing", readPrefixesFx);
		const excluded = new Set(
			(projects?.exclude ?? []).map((id) => `${encodeGameProjectFileStemFn(id)}/`),
		);
		const included =
			projects?.include === undefined
				? undefined
				: new Set(projects.include.map((id) => `${encodeGameProjectFileStemFn(id)}/`));
		const discovered = yield* Effect.forEach(
			prefixes.filter(
				(prefix) =>
					!excluded.has(prefix) && (included === undefined || included.has(prefix)),
			),
			(prefix) =>
				readStorageGamePackFx({
					url: base.href,
					s3,
					bucket,
					prefix,
				}),
			{
				concurrency: 4,
			},
		);
		return {
			url: base.href,
			channel: channel.channel,
			packs: discovered.filter((game) => game !== undefined),
		} satisfies StoragePackCatalog.Source;
	}).pipe(
		Effect.mapError(
			(cause) =>
				new PackCatalogError({
					url,
					reason: "unavailable",
					message: "Could not read the pack catalog.",
					cause,
				}),
		),
	);
