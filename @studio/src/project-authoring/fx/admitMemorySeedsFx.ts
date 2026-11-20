import { Effect } from "effect";
import { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { cloneMemorySourceFn } from "~studio/project-authoring/fn/cloneMemorySourceFn";
import { readProjectRepositoryErrorFn } from "~studio/project-authoring/fn/readProjectRepositoryErrorFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { serializeProjectSnapshotFn } from "~studio/project-authoring/fn/serializeProjectSnapshotFn";
import { assertAtmosphereReferencesFx } from "~studio/project-authoring/fx/assertAtmosphereReferencesFx";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";
import { assertItemIdentitiesFx } from "~studio/project-authoring/fx/assertItemIdentitiesFx";
import { assertMaterialReferencesFx } from "~studio/project-authoring/fx/assertMaterialReferencesFx";
import { assertResourceIdentitiesFx } from "~studio/project-authoring/fx/assertResourceIdentitiesFx";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { MemoryProjectState } from "~studio/project-authoring/type/MemoryProjectState";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const isValidMediaUrlFn = (url: MediaUrl): boolean =>
	typeof url === "string"
		? url.length > 0
		: url !== null && url.key.length > 0 && typeof url.useFx === "function";

export namespace admitMemorySeedsFx {
	export interface Props {
		readonly projects: readonly ProjectPayloadSchema.Type[];
		readonly resources?: readonly MemoryProjectResource[];
	}
}

/** Admits whole memory projects with exactly one valid source per resource version: repository seeds, whole-project replacement and resource source upserts. */
export const admitMemorySeedsFx = Effect.fn("admitMemoryStudioSeedsFx")(function* ({
	projects,
	resources = [],
}: admitMemorySeedsFx.Props) {
	const states = new Map<string, MemoryProjectState>();
	const seeds = yield* Effect.try({
		try: () => ({
			projects: projects.map((project) =>
				ProjectPayloadSchema.parse(serializeProjectFn(project)),
			),
		}),
		catch: (cause) =>
			readProjectRepositoryErrorFn(
				"create-project",
				"The memory Studio project seeds are invalid.",
				cause,
			),
	});

	for (const project of seeds.projects) {
		if (states.has(project.projectId) || project.projectId !== project.config.meta.id)
			return yield* Effect.fail(
				readProjectRepositoryErrorFn(
					"create-project",
					`Studio project identity ${project.projectId} is duplicated or differs from its config.`,
				),
			);
		yield* assertItemIdentitiesFx(project.config, "create-project");
		yield* assertAtmosphereReferencesFx(project.config, "create-project");
		yield* assertMaterialReferencesFx(project.config, "create-project");
		yield* assertConditionReferencesFx(project.config, "create-project");
		yield* assertUniqueLineUidsFx(project.config, "create-project");
		yield* assertResourceIdentitiesFx(project.resources, "create-project");
		if (new Set(project.resources.map(({ uid }) => uid)).size !== project.resources.length)
			return yield* Effect.fail(
				readProjectRepositoryErrorFn(
					"create-project",
					`Studio project ${project.projectId} has duplicate resource IDs.`,
				),
			);
		yield* Effect.try({
			try: () => ProjectSchema.parse(serializeProjectSnapshotFn(project)),
			catch: (cause) =>
				readProjectRepositoryErrorFn(
					"create-project",
					"The project UID inventory or cursor is invalid.",
					cause,
				),
		});
		const sources = new Map<number, Pick<MemoryProjectResource, "source" | "pack">>();
		for (const resource of project.resources) {
			const matches = resources.filter(
				({ identity }) =>
					identity.projectId === project.projectId &&
					identity.resourceUid === resource.uid &&
					identity.version === resource.version,
			);
			const source = matches[0]?.source;
			if (matches.length !== 1 || source === undefined)
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						"create-project",
						`Resource ${project.projectId}/${resource.uid}@${resource.version} requires exactly one memory source.`,
					),
				);
			const admittedSource = yield* Effect.try({
				try: () => {
					if ("url" in source) {
						if (!isValidMediaUrlFn(source.url))
							throw new Error(
								"A memory resource requires a media URL or read capability.",
							);
						return {
							url: source.url,
						};
					}
					if ("path" in source) {
						if (source.path.length === 0)
							throw new Error("A native resource path must be non-empty.");
						return {
							path: source.path,
						};
					}
					const body = ResourceSchema.parse(source.resource);
					if (
						body.uid !== resource.uid ||
						body.type !== resource.type ||
						body.bytes.byteLength !== resource.size
					)
						throw new Error("Memory resource bytes do not match their descriptor.");
					return {
						resource: {
							...body,
							bytes: new Uint8Array(body.bytes),
						},
					};
				},
				catch: (cause) =>
					readProjectRepositoryErrorFn(
						"create-project",
						`Memory resource ${resource.uid} is invalid.`,
						cause,
					),
			});
			const pack = matches[0]?.pack;
			const visual = resource.type === "artwork" || resource.type === "image";
			if (visual && (resource.pack === undefined || pack === undefined))
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						"create-project",
						`Resource ${resource.uid} requires its pack body.`,
					),
				);
			if (!visual && (resource.pack !== undefined || pack !== undefined))
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						"create-project",
						`Nonvisual resource ${resource.uid} cannot have a pack body.`,
					),
				);
			if (
				// biome-ignore lint/plugin/review-long-condition: An inline pack must match the resource identity, media type and declared size as one consistency check.
				pack !== undefined &&
				"resource" in pack &&
				(pack.resource.uid !== resource.uid ||
					pack.resource.type !== resource.type ||
					pack.resource.bytes.byteLength !== resource.pack?.size)
			)
				return yield* Effect.fail(
					readProjectRepositoryErrorFn(
						"create-project",
						`Resource ${resource.uid} pack bytes do not match their descriptor.`,
					),
				);
			sources.set(resource.uid, {
				source: admittedSource,
				...(pack === undefined
					? {}
					: {
							pack: cloneMemorySourceFn(pack),
						}),
			});
		}
		states.set(project.projectId, {
			project,
			sources,
		});
	}
	if (
		resources.some(
			({ identity }) =>
				!states
					.get(identity.projectId)
					?.project.resources.some(
						({ uid, version }) =>
							uid === identity.resourceUid && version === identity.version,
					),
		)
	)
		return yield* Effect.fail(
			readProjectRepositoryErrorFn(
				"create-project",
				"Memory resource sources must belong to an admitted project.",
			),
		);
	return states;
});
