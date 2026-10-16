import { paginateListObjectsV2, type S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import type { StoragePackCatalog } from "../service/StoragePackCatalog";
import { PackChannelSchema } from "../schema/PackChannelSchema";
import { PackCatalogError } from "../error/PackCatalogError";
import { readStoragePackObjectFx } from "./readStoragePackObjectFx";
import { readStorageGamePackFx } from "./readStorageGamePackFx";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

export namespace readStoragePackSourceFx {
	export interface Props {
		readonly url: string;
		readonly s3: S3Client;
		readonly bucket: string;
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
export const readStoragePackSourceFx = ({ url, s3, bucket }: readStoragePackSourceFx.Props) =>
	Effect.gen(function* () {
		const base = yield* Effect.try(() => {
			const location = new URL(url);
			if (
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
		const prefixes = yield* Effect.tryPromise(async (signal) => {
			const roots: string[] = [];
			for await (const page of paginateListObjectsV2(
				{
					client: s3,
					stopOnSameToken: true,
				},
				{
					Bucket: bucket,
					Delimiter: "/",
				},
				{
					abortSignal: AbortSignal.any([
						signal,
						AbortSignal.timeout(10_000),
					]),
				},
			)) {
				for (const { Prefix } of page.CommonPrefixes ?? []) {
					if (
						Prefix !== undefined &&
						/^[^/]+\/$/.test(Prefix) &&
						Prefix !== "catalog/" &&
						Prefix !== "site/"
					)
						roots.push(Prefix);
				}
			}
			return roots;
		});
		const discovered = yield* Effect.forEach(
			prefixes,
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
