import type { prepareCachedVisualResourceFx } from "~/game-config-resource/fx/prepareCachedVisualResourceFx";
import { Effect, FileSystem, Path } from "effect";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { SerapackLimits } from "~shared/SerapackLimits";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameProjectManifestFileName } from "~/game-config-source/constant/GameProjectReference";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { ManifestSchema } from "~/serapack-artifact/schema/ManifestSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ManifestResourceSchema } from "~/serapack-artifact/schema/ManifestResourceSchema";
import { readResourceMetadataFx } from "~/game-config-resource/fx/readResourceMetadataFx";
import { preparePackedArtworkFx } from "~/game-config-resource/fx/preparePackedArtworkFx";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { ResourceProcessingConcurrency } from "~/game-config-resource/constant/ResourceProcessingConcurrency";

export namespace prepareSerapackPayloadFx {
	export interface Resource extends ManifestResourceSchema.Type {
		readonly source: string | Buffer;
	}
	export interface Props {
		readonly input: string;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly version: string;
		readonly visualCache?: prepareCachedVisualResourceFx.Cache;
	}
}

const serializeJsonFx = Effect.fn("prepareSerapackPayloadFx.serializeJsonFx")(
	(value: unknown, maxBytes: number, label: string) =>
		Effect.try({
			try: () => {
				const json = JSON.stringify(value);
				if (json === undefined) throw new Error(`Serapack ${label} cannot be serialized.`);
				const body = Buffer.from(json, "utf8");
				if (body.byteLength > maxBytes)
					throw new Error(`Serapack ${label} exceeds the ${maxBytes} byte limit.`);
				return body;
			},
			catch: (cause) => cause,
		}),
);

/** Selects and bounds direct archive inputs; the caller keeps project sources unchanged during Build. */
export const prepareSerapackPayloadFx = Effect.fn("prepareSerapackPayloadFx")(function* ({
	input,
	config,
	resources,
	version,
	visualCache,
}: prepareSerapackPayloadFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const projectManifestSource = yield* fileSystem.readFileString(
		path.join(input, GameProjectManifestFileName),
	);
	const projectManifest = yield* Effect.try({
		try: () => GameProjectManifestSchema.parse(JSON.parse(projectManifestSource)),
		catch: (cause) => cause,
	});
	const musicUids = new Set(
		readGameResourceUsagesFn(prepareGameConfigFn(config))
			.filter((usage) => usage.resourceType === "music")
			.map((usage) => usage.resourceUid),
	);
	const selected = resources.filter(
		(resource) => resource.type !== "music" || musicUids.has(resource.uid),
	);
	let cacheHits = 0;
	let cacheMisses = 0;
	const preparedResources = yield* Effect.forEach(
		selected,
		(resource) =>
			Effect.gen(function* () {
				const metadata = yield* readResourceMetadataFx(
					path.join(path.dirname(resource.path), `${resource.uid}.json`),
				);
				let source: string | Buffer = resource.path;
				let length: number;
				if (resource.type === "artwork") {
					const prepared = yield* preparePackedArtworkFx({
						source: resource.path,
						width: ArtworkLimits.packedMaxDimension,
						cache: visualCache,
					});
					source = prepared.source;
					length = prepared.bytes;
					if (prepared.resized) {
						if (prepared.cacheHit) cacheHits += 1;
						else cacheMisses += 1;
					}
				} else {
					length = Number((yield* fileSystem.stat(resource.path)).size);
				}
				return {
					uid: resource.uid,
					type: resource.type,
					source,
					length,
					metadata,
				} satisfies prepareSerapackPayloadFx.Resource;
			}).pipe(
				// Accepted native encoders/cache writes settle before a failed batch returns.
				Effect.uninterruptible,
			),
		{
			concurrency: ResourceProcessingConcurrency,
		},
	);
	if (visualCache !== undefined)
		yield* Effect.log(
			`Packed Artwork resize cache: ${cacheHits} hits, ${cacheMisses} conversions.`,
		);
	const configBody = yield* serializeJsonFx(config, SerapackLimits.maxConfigBytes, "config");
	const manifest = ManifestSchema.parse({
		version,
		serakki: SerakkiVersionSchema.parse(SerakkiAppVersion),
		projectRevision: projectManifest.revision,
		length: configBody.byteLength,
		resources: preparedResources.map(({ uid, type, length, metadata }) => ({
			uid,
			type,
			length,
			metadata,
		})),
	});
	const manifestBody = yield* serializeJsonFx(
		manifest,
		SerapackLimits.maxManifestBytes,
		"manifest",
	);
	const payloadLength =
		4 +
		manifestBody.byteLength +
		configBody.byteLength +
		preparedResources.reduce((total, resource) => total + resource.length, 0);
	if (payloadLength < 1 || payloadLength > SerapackLimits.maxPayloadBytes)
		return yield* Effect.fail(new Error(`Invalid Serapack payload length ${payloadLength}.`));
	return {
		config: configBody,
		manifest: manifestBody,
		projectRevision: projectManifest.revision,
		resources: preparedResources,
	} as const;
});
