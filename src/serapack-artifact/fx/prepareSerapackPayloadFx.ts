import type { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { Effect, FileSystem, Path } from "effect";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { SerapackLimits } from "~shared/SerapackLimits";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameProjectManifestFileName } from "~/game-config-source/constant/GameProjectReference";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { ManifestSchema } from "~/serapack-artifact/schema/ManifestSchema";
import { stageSerapackResourcesFx } from "./stageSerapackResourcesFx";

export namespace prepareSerapackPayloadFx {
	export interface Props {
		readonly input: string;
		readonly temporary: string;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly version: string;
		readonly skipValidation?: boolean;
		readonly visualCache?: writeCachedVisualResourceFx.Cache;
	}
}

const writeJsonFileFx = Effect.fn("prepareSerapackPayloadFx.writeJsonFileFx")(
	(target: string, value: unknown, maxBytes: number, label: string) =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const json = yield* Effect.try({
				try: () => JSON.stringify(value),
				catch: (cause) => cause,
			});
			if (json === undefined)
				return yield* Effect.fail(new Error(`Serapack ${label} cannot be serialized.`));
			const length = Buffer.byteLength(json, "utf8");
			if (length > maxBytes)
				return yield* Effect.fail(
					new Error(`Serapack ${label} exceeds the ${maxBytes} byte limit.`),
				);
			yield* fileSystem.writeFileString(target, json);
			return length;
		}),
);

/** Prepares and bounds the exact payload shared by validation and packing. */
export const prepareSerapackPayloadFx = Effect.fn("prepareSerapackPayloadFx")(function* ({
	input,
	temporary,
	config,
	resources,
	version,
	skipValidation = false,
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
	yield* fileSystem.makeDirectory(temporary, {
		recursive: true,
	});
	const stagedResources = yield* stageSerapackResourcesFx({
		config,
		resources,
		targetDirectory: path.join(temporary, "resources"),
		skipValidation,
		visualCache,
	});
	const configPath = path.join(temporary, "config.json");
	const configLength = yield* writeJsonFileFx(
		configPath,
		config,
		SerapackLimits.maxConfigBytes,
		"config",
	);
	const manifestPath = path.join(temporary, "manifest.json");
	const manifest = ManifestSchema.parse({
		version,
		serakki: SerakkiVersionSchema.parse(SerakkiAppVersion),
		projectRevision: projectManifest.revision,
		length: configLength,
		resources: stagedResources.map(({ uid, type, length }) => ({
			uid,
			type,
			length,
		})),
	});
	const manifestLength = yield* writeJsonFileFx(
		manifestPath,
		manifest,
		SerapackLimits.maxManifestBytes,
		"manifest",
	);
	const payloadLength =
		4 +
		manifestLength +
		configLength +
		stagedResources.reduce((total, resource) => total + resource.length, 0);
	if (payloadLength < 1 || payloadLength > SerapackLimits.maxPayloadBytes)
		return yield* Effect.fail(new Error(`Invalid Serapack payload length ${payloadLength}.`));
	return {
		configPath,
		manifestPath,
		projectRevision: projectManifest.revision,
		resources: stagedResources,
	} as const;
});
