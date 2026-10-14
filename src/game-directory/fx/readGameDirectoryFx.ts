import { Effect, FileSystem, Path } from "effect";
import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { readResourceMetadataFx } from "~/game-config-resource/fx/readResourceMetadataFx";
import type { GameDirectory } from "../type/GameDirectory";
import { admitGameRuntimeFx } from "./admitGameRuntimeFx";
import { hashGameDirectoryFx } from "./hashGameDirectoryFx";

export namespace readGameDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly expectedPackageId?: string;
		readonly runtime?: GameRuntimeEnumSchema.Type;
		readonly skipValidation?: boolean;
	}
}

/** Editor source and distributed games share the canonical compiler and reference admission. */
export const readGameDirectoryFx = Effect.fn("readGameDirectoryFx")(function* ({
	input,
	expectedPackageId,
	runtime,
	skipValidation,
}: readGameDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const compilation = yield* compileGameDirectoryFx({
		input: root,
		skipValidation,
	});
	const config = yield* assertGameConfigValidFx(compilation);
	if (runtime !== undefined) yield* admitGameRuntimeFx(runtime, config.meta.runtime);
	if (expectedPackageId !== undefined && expectedPackageId !== config.meta.id)
		return yield* Effect.fail(
			new Error(
				`Game was addressed as package ${expectedPackageId}, but its config declares ${config.meta.id}.`,
			),
		);
	const identity = compilation.projectIdentity;
	if (identity === undefined)
		return yield* Effect.fail(new Error("The game has no project identity."));
	const manifestSource = yield* fileSystem.readFileString(path.join(root, "project.json"));
	const manifest = yield* Effect.try({
		try: () => GameProjectManifestSchema.parse(JSON.parse(manifestSource)),
		catch: (cause) => cause,
	});
	const resources = yield* Effect.forEach(compilation.resources, (resource) =>
		Effect.gen(function* () {
			const metadata = yield* readResourceMetadataFx(
				path.join(path.dirname(resource.path), `${resource.uid}.json`),
			);
			const size = Number((yield* fileSystem.stat(resource.path)).size);
			return {
				...resource,
				size,
				metadata,
			};
		}),
	);
	return {
		root,
		config,
		packageId: config.meta.id,
		version: identity.version,
		serakki: manifest.serakki,
		projectRevision: manifest.revision,
		contentHash: yield* hashGameDirectoryFx(root),
		resources,
		json: compilation.json,
		diagnostics: compilation.diagnostics,
	} satisfies GameDirectory;
});
