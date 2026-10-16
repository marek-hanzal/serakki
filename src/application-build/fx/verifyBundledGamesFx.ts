import { Effect, FileSystem, Path } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";

export namespace verifyBundledGamesFx {
	export interface Props {
		readonly input: string;
		readonly runtime: GameRuntimeEnumSchema.Type;
	}
}

/** Packaging admits the prepared distribution without rebuilding or replacing its files. */
export const verifyBundledGamesFx = Effect.fn("verifyBundledGamesFx")(function* ({
	input,
	runtime,
}: verifyBundledGamesFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const entries = yield* fileSystem.readDirectory(input);
	if (
		!entries.includes("default") ||
		entries.some((entry) => entry !== "default" && entry !== "additional")
	)
		return yield* Effect.fail(
			new Error("Expected a default game and only additional game directories."),
		);
	const additional = entries.includes("additional")
		? yield* fileSystem.readDirectory(path.join(input, "additional"))
		: [];
	if (runtime === "mini" && additional.length > 0)
		return yield* Effect.fail(new Error("A Mini distribution accepts only its default game."));
	const games = [
		{
			directory: path.join(input, "default"),
			stem: undefined,
		},
		...additional.map((stem) => ({
			directory: path.join(input, "additional", stem),
			stem,
		})),
	];
	const packageIds = new Set<string>();
	for (const { directory, stem } of games) {
		const game = yield* readGameDirectoryFx({
			input: directory,
			runtime,
		});
		if (packageIds.has(game.packageId))
			return yield* Effect.fail(
				new Error(`Duplicate bundled package ID: ${game.packageId}.`),
			);
		packageIds.add(game.packageId);
		if (stem !== undefined && stem !== encodeGameProjectFileStemFn(game.packageId))
			return yield* Effect.fail(
				new Error(`Bundled game directory does not match package ID: ${game.packageId}.`),
			);
		yield* hashGameDirectoryFx(directory);
		const expected = new Set([
			"pack.json",
			...game.resources.map(readGameResourcePathFn),
		]);
		const files = yield* fileSystem.readDirectory(directory);
		if (files.length !== expected.size || files.some((file) => !expected.has(file)))
			return yield* Effect.fail(
				new Error(`Bundled game ${game.packageId} contains unexpected files.`),
			);
	}
});
