import { Effect, FileSystem, Option } from "effect";
import { match, P } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { readMaterialTextureChannelsFn } from "~/artwork-material/fn/readMaterialTextureChannelsFn";
import { readMaterialBakeRecipeFn } from "~/artwork-material/fn/readMaterialBakeRecipeFn";
import { bakeArtworkMaterialFx } from "~/artwork-material/fx/bakeArtworkMaterialFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";

export namespace prepareProjectMaterialsFx {
	export interface Props {
		readonly previous?: Pick<ProjectPayloadSchema.Type, "config" | "resources">;
		readonly materials: readonly MaterialSchema.Type[];
		readonly resources: readonly ProjectResourceSchema.Type[];
		readonly sources: ReadonlyMap<string, Pick<MemoryProjectResource, "source" | "pack">>;
		readonly versionFx: Effect.Effect<string>;
	}
	export interface Output {
		readonly materials: readonly MaterialSchema.Type[];
		readonly resources: readonly ProjectResourceSchema.Type[];
		readonly sources: ReadonlyMap<string, Pick<MemoryProjectResource, "source" | "pack">>;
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
		.otherwise((source) => readMediaBytesFx(source.download ?? source.url));
});

/** The repository publishes complete prepared files and placement metadata in its ordinary Save. */
export const prepareProjectMaterialsFx = Effect.fn("prepareProjectMaterialsFx")(function* (
	props: prepareProjectMaterialsFx.Props,
) {
	const expected = new Set(
		props.materials.flatMap((material) =>
			readMaterialTextureChannelsFn(material).map((channel) =>
				readMaterialBakeResourceUidFn(material.uid, channel),
			),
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
	const loads = new Map<string, Effect.Effect<Uint8Array, unknown>>();
	const readInputFx = Effect.fnUntraced(function* (uid: string) {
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
			Effect.gen(function* () {
				const old = previous.get(material.uid);
				const recipe = readMaterialBakeRecipeFn(material);
				const channels = readMaterialTextureChannelsFn(material);
				for (const channel of channels) {
					const uid = readMaterialBakeResourceUidFn(material.uid, channel);
					const existing = resources.get(uid);
					if (existing !== undefined && existing.type !== "material")
						return yield* Effect.fail(
							new Error(
								`Prepared Material filename ${uid} is already used by an authored resource.`,
							),
						);
				}
				const complete = channels.every((channel) =>
					sources.has(readMaterialBakeResourceUidFn(material.uid, channel)),
				);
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
					for (const channel of channels) {
						const uid = readMaterialBakeResourceUidFn(material.uid, channel);
						resources.delete(uid);
						sources.delete(uid);
					}
					const { baked: _baked, ...unprepared } = material;
					return unprepared;
				}
				const retained = old?.baked ?? (old === undefined ? material.baked : undefined);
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
						baked: retained,
					};
				const baked = yield* bakeArtworkMaterialFx({
					material,
					readSourceFx: readInputFx,
				});
				for (const channel of channels) {
					const bytes = baked.textures[channel];
					if (bytes === undefined) continue;
					const uid = readMaterialBakeResourceUidFn(material.uid, channel);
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
					baked: baked.data,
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
		].sort((a, b) => a.uid.localeCompare(b.uid)),
		sources,
	} satisfies prepareProjectMaterialsFx.Output;
});
