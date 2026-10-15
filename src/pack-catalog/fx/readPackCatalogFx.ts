import {
	GetObjectCommand,
	paginateListObjectsV2,
	S3ServiceException,
	type S3Client,
} from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readGamePackCoverFn } from "~/game-pack/fn/readGamePackCoverFn";
import { PackChannelSchema } from "../schema/PackChannelSchema";
import { PackCatalogSchema } from "../schema/PackCatalogSchema";
import { PackCatalogError } from "../error/PackCatalogError";

export namespace readPackCatalogFx {
	export interface Props {
		readonly url: string;
		readonly s3: S3Client;
		readonly bucket: string;
	}
}

const readObjectFx = (s3: S3Client, bucket: string, key: string, limit: number, optional = false) =>
	Effect.tryPromise(async (signal) => {
		const requestSignal = AbortSignal.any([
			signal,
			AbortSignal.timeout(10_000),
		]);
		const object = await s3
			.send(
				new GetObjectCommand({
					Bucket: bucket,
					Key: key,
				}),
				{
					abortSignal: requestSignal,
				},
			)
			.catch((cause: unknown) => {
				if (
					optional &&
					cause instanceof S3ServiceException &&
					cause.$metadata.httpStatusCode === 404
				)
					return undefined;
				throw cause;
			});
		if (object === undefined) return undefined;
		if (object.Body === undefined) throw new Error("Storage returned no manifest body.");
		const reader = object.Body.transformToWebStream().getReader();
		const cancelFn = () => {
			void reader.cancel().catch(() => undefined);
		};
		requestSignal.addEventListener("abort", cancelFn, {
			once: true,
		});
		const chunks: Uint8Array[] = [];
		let length = 0;
		try {
			while (true) {
				requestSignal.throwIfAborted();
				const chunk = await reader.read();
				if (chunk.done) break;
				length += chunk.value.byteLength;
				if (length > limit) throw new Error("Storage manifest exceeds its limit.");
				chunks.push(chunk.value);
			}
		} finally {
			requestSignal.removeEventListener("abort", cancelFn);
			await reader.cancel();
		}
		requestSignal.throwIfAborted();
		const bytes = new Uint8Array(length);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.byteLength;
		}
		return bytes;
	});

const decodeJsonFx = (bytes: Uint8Array) =>
	Effect.try(() =>
		JSON.parse(
			new TextDecoder("utf-8", {
				fatal: true,
			}).decode(bytes),
		),
	);

/** Storage folders and their current full pack manifests are the only discovery truth. */
export const readPackCatalogFx = ({ url, s3, bucket }: readPackCatalogFx.Props) =>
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
		const metadata = yield* readObjectFx(s3, bucket, "catalog.json", 16 * 1024);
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
						Prefix !== "publication-receipts/"
					)
						roots.push(Prefix);
				}
			}
			return roots;
		});
		const discovered = yield* Effect.forEach(
			prefixes,
			(prefix) =>
				Effect.gen(function* () {
					const bytes = yield* readObjectFx(
						s3,
						bucket,
						`${prefix}pack.json`,
						32 * 1024 * 1024,
						true,
					);
					if (bytes === undefined) return undefined;
					const pack = yield* decodeJsonFx(bytes).pipe(
						Effect.flatMap((value) => Effect.try(() => GamePackSchema.parse(value))),
					);
					if (`${encodeGameProjectFileStemFn(pack.projectId)}/` !== prefix)
						return yield* Effect.fail(
							new Error("Pack identity differs from its storage directory."),
						);
					const incompatibility = readSerakkiVersionIncompatibilityFn(
						"Game",
						pack.serakki,
					);
					if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
					const hash = yield* Effect.promise(async () =>
						Array.from(
							new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
							(byte) => byte.toString(16).padStart(2, "0"),
						).join(""),
					);
					const cover = readGamePackCoverFn(pack);
					if (cover !== undefined && !/^[a-f0-9]{64}$/.test(cover.version))
						return yield* Effect.fail(
							new Error("Catalog covers require content-addressed media."),
						);
					return {
						projectId: pack.projectId,
						title: pack.config.meta.title,
						runtime: pack.config.meta.runtime,
						version: pack.version,
						hash,
						packUrl: new URL(
							`${encodeURIComponent(prefix.slice(0, -1))}/releases/${hash}/pack.json`,
							base,
						).href,
						...(cover === undefined
							? {}
							: {
									coverUrl: new URL(`catalog/${cover.version}.avif`, base).href,
								}),
					};
				}),
			{
				concurrency: 4,
			},
		);
		return yield* Effect.try(() =>
			PackCatalogSchema.parse({
				url: base.href,
				channel: channel.channel,
				games: discovered
					.filter((game) => game !== undefined)
					.sort((left, right) => left.title.localeCompare(right.title)),
			}),
		);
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
