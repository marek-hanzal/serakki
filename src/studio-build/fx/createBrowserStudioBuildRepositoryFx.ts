import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { Effect } from "effect";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { optimizeGameConfigFn } from "~/game-config/fn/optimizeGameConfigFn";
import { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import type { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";

export namespace createBrowserStudioBuildRepositoryFx {
	export interface Props {
		readonly repository: ProjectRepository.Service &
			Pick<StudioBuildRepository.Service, "saveBuildVersionFx">;
	}
}

const readSnapshotKeyFn = (project: ProjectPayloadSchema.Type) =>
	JSON.stringify({
		snapshot: serializeProjectSnapshotFn(project, []),
		resources: project.resources,
	});

const readResourcePathDiagnosticsFn = (
	resources: ReadonlyArray<ResourceDescriptorSchema.Type>,
): GameDiagnosticsSchema.Type => {
	// Source portability remains mandatory for unused Music, as in directory compilation.
	const sourceBodies = resources.flatMap(({ type, path }, index) =>
		(type === "artwork" || type === "image"
			? [
					path,
					`${path.slice(0, -".avif".length)}.pack.avif`,
				]
			: [
					path,
				]
		).map((path) => ({
			index,
			path,
		})),
	);
	const collision = readPortableProjectFileCollisionFn(sourceBodies.map(({ path }) => path));
	return collision === undefined
		? []
		: [
				{
					code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
					severity: "error",
					path: [
						"resources",
						sourceBodies.reduce(
							(index, body) => (body.path === collision.target ? body.index : index),
							-1,
						),
						"uid",
					],
					source: "project.json",
					message: `Resource paths ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on a portable filesystem.`,
					issueCode: "resource-path-collision",
				},
			];
};

/** Prepares one validated compiled snapshot; only Save as reads and hashes its selected media. */
export const createBrowserStudioBuildRepositoryFx = Effect.fn(
	"createBrowserStudioBuildRepositoryFx",
)(({ repository }: createBrowserStudioBuildRepositoryFx.Props) =>
	Effect.succeed({
		saveBuildVersionFx: repository.saveBuildVersionFx,
		buildProjectFx: ({ projectId }) =>
			Effect.gen(function* () {
				const project = yield* repository.readProjectFx(projectId);
				if (project === null)
					return yield* Effect.fail(
						new Error(`Studio project ${projectId} does not exist.`),
					);
				const snapshotKey = readSnapshotKeyFn(project);
				const source = serializeProjectSnapshotFn(project, []);
				const descriptors = project.resources.map(({ uid, type }) => ({
					uid,
					type,
					path: `${type}/${uid}.${readResourceExtensionFn(type, uid)}`,
				}));
				const compilation = yield* compileGameSourceFx(
					{
						path: "project.json",
						value: source.config,
					},
					false,
					descriptors,
				);
				const diagnostics = [
					...readResourcePathDiagnosticsFn(descriptors),
					...compilation.diagnostics,
				];
				const sourceConfig = yield* assertGameConfigValidFx({
					...compilation,
					diagnostics,
				});
				const config = optimizeGameConfigFn(sourceConfig);
				const music = new Set(
					readGameResourceUsagesFn(prepareGameConfigFn(config))
						.filter(({ resourceType }) => resourceType === "music")
						.map(({ resourceUid }) => resourceUid),
				);
				const resources = yield* Effect.forEach(
					project.resources.filter(({ uid, type }) => type !== "music" || music.has(uid)),
					({ uid, type, title, size, version, pack }) => {
						const body =
							type === "artwork" || type === "image"
								? pack
								: {
										size,
										version,
									};
						return body === undefined
							? Effect.fail(new Error(`Resource ${uid} has no prepared body.`))
							: Effect.succeed({
									uid,
									type,
									title,
									size: body.size,
									version: body.version,
								});
					},
				);
				const { $schema: _schema, ...compiledConfig } = config;
				const pack = {
					projectId,
					version: formatVersionFn(source.version),
					serakki: source.serakki,
					projectRevision: source.revision,
					config: compiledConfig,
				};
				const estimatedPack = JSON.stringify({
					...pack,
					resources: resources.map(({ uid, type, title, size }) => ({
						uid,
						type,
						title,
						size,
						version: "0".repeat(64),
					})),
				});
				const current = yield* repository.readProjectFx(projectId);
				if (current === null || readSnapshotKeyFn(current) !== snapshotKey)
					return yield* Effect.fail(new Error("The project changed. Build again."));
				return yield* Effect.try(() =>
					StudioProjectBuildSchema.parse({
						projectId,
						version: pack.version,
						revision: project.revision,
						size:
							new TextEncoder().encode(estimatedPack).byteLength +
							resources.reduce((total, resource) => total + resource.size, 0),
						diagnostics,
						pack,
						resources,
					}),
				);
			}).pipe(
				Effect.mapError((cause) =>
					cause instanceof ProjectRepositoryError
						? cause
						: new ProjectRepositoryError({
								operation: "build-project",
								message:
									cause instanceof Error
										? cause.message
										: "The Studio project could not be built.",
								...(cause instanceof GameValidationError
									? {
											diagnostics: cause.diagnostics,
										}
									: {}),
								cause,
							}),
				),
			),
	} satisfies StudioBuildRepository.Service),
);
