import type { z } from "zod";
import { Effect, FileSystem, Option } from "effect";
import { match, P } from "ts-pattern";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { readMaterialTextureChannelsFn } from "~/artwork-material/fn/readMaterialTextureChannelsFn";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import { readMaterialBakeRecipeFn } from "~studio/artwork-material/fn/readMaterialBakeRecipeFn";
import { bakeArtworkMaterialFx } from "~studio/artwork-material/fx/bakeArtworkMaterialFx";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

export namespace prepareProjectMaterialsFx {
	export interface Props {
		readonly previous?: Pick<ProjectPayloadSchema.Type, "config" | "resources">;
		readonly materials: readonly MaterialSchema.Type[];
		readonly resources: readonly z.infer<typeof ResourceProjectionSchema>[];
		readonly sources: ReadonlyMap<number, Pick<MemoryProjectResource, "source" | "pack">>;
		readonly versionFx: Effect.Effect<string>;
		readonly uidFx: Effect.Effect<number>;
	}
	export interface Output {
		readonly materials: readonly MaterialSchema.Type[];
		readonly resources: readonly z.infer<typeof ResourceProjectionSchema>[];
		readonly sources: ReadonlyMap<number, Pick<MemoryProjectResource, "source" | "pack">>;
	}
}

const readBytesFx = Effect.fnUntraced(function* (source: MemoryProjectResource["source"]) {
	return yield* match(source)
		.with(
			{
				resource: P.select(),
			},
			(resource) => Effect.succeed(resource.bytes),
		)
		.with(
			{
				path: P.select(),
			},
			(path) =>
				Effect.flatMap(Effect.serviceOption(FileSystem.FileSystem), (fs) =>
					Option.isNone(fs)
						? Effect.fail(new Error("Material source requires filesystem access."))
						: fs.value.readFile(path),
				),
		)
		.otherwise((source) => readMediaBytesFx(source.url));
});

/** The repository publishes complete prepared files and placement metadata in its ordinary Save. */
export const prepareProjectMaterialsFx = Effect.fn("prepareProjectMaterialsFx")(function* (
	props: prepareProjectMaterialsFx.Props,
) {
	const expected = new Set(
		props.materials.flatMap((material) =>
			readMaterialTextureChannelsFn(material).flatMap((channel) => {
				const uid = readMaterialBakeResourceUidFn(material, channel);
				return uid === undefined
					? []
					: [
							uid,
						];
			}),
		),
	);
	const resources = new Map(
		props.resources
			.filter((resource) => resource.type !== "material" || expected.has(resource.uid))
			.map((resource) => [
				resource.uid,
				resource,
			]),
	);
	const sources = new Map(
		[
			...props.sources,
		].filter(([uid]) => resources.has(uid)),
	);
	const previous = new Map(
		props.previous?.config.materials.map((material) => [
			material.uid,
			material,
		]),
	);
	const versions = new Map(
		props.previous?.resources.map((resource) => [
			resource.uid,
			resource.pack?.version,
		]),
	);
	const loads = new Map<number, Effect.Effect<Uint8Array, unknown>>();
	const readInputFx = Effect.fnUntraced(function* (uid: number) {
		let load = loads.get(uid);
		if (load === undefined) {
			const source = sources.get(uid)?.pack;
			if (source === undefined)
				return yield* Effect.fail(new Error(`Material Artwork ${uid} is not prepared.`));
			load = yield* Effect.cached(readBytesFx(source));
			loads.set(uid, load);
		}
		return yield* load;
	});
	const materials = yield* Effect.forEach(
		props.materials,
		(material) =>
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Reuse, invalidation, missing inputs and all baked channels of one Material form one prepared publication that preserves retained resource UIDs.
			Effect.gen(function* () {
				const old = previous.get(material.uid);
				const retained = old?.baked ?? (old === undefined ? material.baked : undefined);
				const recipe = readMaterialBakeRecipeFn(material);
				const channels = readMaterialTextureChannelsFn(material);
				const channelUids: Partial<
					Record<
						import("~/artwork-material/type/MaterialBake").MaterialBake.Channel,
						number
					>
				> = {};
				for (const channel of channels) {
					const uid = retained?.resources[channel];
					if (uid === undefined) continue;
					const existing = resources.get(uid);
					if (existing !== undefined && existing.type !== "material")
						return yield* Effect.fail(
							new Error(`Material resource ${uid} belongs to an authored resource.`),
						);
					channelUids[channel] = uid;
				}
				const complete = channels.every((channel) => {
					const uid = channelUids[channel];
					return uid !== undefined && sources.has(uid);
				});
				const changed =
					old !== undefined &&
					(!equalProjectValueFn(recipe, readMaterialBakeRecipeFn(old)) ||
						Object.values(recipe.inputs).some(
							(uid) =>
								uid !== undefined &&
								resources.get(uid)?.pack?.version !== versions.get(uid),
						));
				if (
					Object.values(recipe.inputs).some(
						(uid) => uid !== undefined && sources.get(uid)?.pack === undefined,
					)
				) {
					for (const uid of Object.values(channelUids)) {
						resources.delete(uid);
						sources.delete(uid);
					}
					const { baked: _baked, ...unprepared } = material;
					return unprepared;
				}
				if (
					old !== undefined &&
					!changed &&
					retained === undefined &&
					equalProjectValueFn(
						{
							...material,
							baked: undefined,
						},
						{
							...old,
							baked: undefined,
						},
					)
				)
					return {
						...material,
						baked: undefined,
					};
				if (complete && !changed && retained !== undefined)
					return {
						...material,
						baked: {
							...retained,
							resources: channelUids,
						},
					};
				const baked = yield* bakeArtworkMaterialFx({
					material,
					readSourceFx: readInputFx,
				});
				for (const channel of channels) {
					const bytes = baked.textures[channel];
					if (bytes === undefined) continue;
					const uid = channelUids[channel] ?? (yield* props.uidFx);
					channelUids[channel] = uid;
					resources.set(uid, {
						uid,
						type: "material",
						title: material.title,
						size: bytes.byteLength,
						version: yield* props.versionFx,
					});
					sources.set(uid, {
						source: {
							resource: {
								uid,
								type: "material",
								bytes,
							},
						},
					});
				}
				return {
					...material,
					baked: {
						...baked.data,
						resources: channelUids,
					},
				};
			}),
		{
			concurrency: 2,
		},
	);
	return {
		materials,
		resources: [
			...resources.values(),
		].sort((a, b) => a.uid - b.uid),
		sources,
	} satisfies prepareProjectMaterialsFx.Output;
});
