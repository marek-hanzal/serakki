import { Effect, FileSystem, Path } from "effect";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { hashGameDirectoryFx } from "~studio/game-directory/fx/hashGameDirectoryFx";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";

/** Copies only a pack and its declared bodies, then verifies the copied artifact. */
export const copyGameDirectoryFx = Effect.fn("copyGameDirectoryFx")(function* ({
	input,
	output,
}: {
	readonly input: string;
	readonly output: string;
}) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const directory = yield* readGameDirectoryFx({
		input,
	});
	// Native mkdir/copyFile cannot abort; join each accepted mutation before callers clean up.
	yield* fileSystem
		.makeDirectory(output, {
			recursive: true,
		})
		.pipe(Effect.uninterruptible);
	for (const relative of [
		"pack.json",
		...directory.resources.map(readGameResourcePathFn),
	])
		yield* fileSystem
			.copyFile(path.join(directory.root, relative), path.join(output, relative))
			.pipe(Effect.uninterruptible);
	if ((yield* hashGameDirectoryFx(output)) !== directory.contentHash)
		return yield* Effect.fail(new Error("The copied game differs from its admitted pack."));
	return directory;
});
