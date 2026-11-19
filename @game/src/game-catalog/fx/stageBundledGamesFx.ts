import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { FileSystem, Effect, Exit } from "effect";
import { dirname, join } from "node:path";

export namespace stageBundledGamesFx {
	export interface Props {
		readonly source: string;
		readonly packs?: ReadonlyArray<string>;
		readonly outputDirectory: string;
	}
}

/** Claims a new bundle directory; failure retires only the output acquired by this operation. */
export const stageBundledGamesFx = Effect.fn("stageBundledGamesFx")(function* ({
	source,
	packs,
	outputDirectory,
}: stageBundledGamesFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.makeDirectory(dirname(outputDirectory), {
		recursive: true,
	});
	return yield* Effect.acquireUseRelease(
		fileSystem.makeDirectory(outputDirectory),
		() =>
			Effect.gen(function* () {
				const pending = join(outputDirectory, ".bundle.pending");
				const initial = yield* copyGameDirectoryFx({
					input: source,
					output: pending,
				});
				const packageIds = new Set([
					initial.packageId,
				]);
				const admitted = [];
				for (const [index, input] of (packs ?? []).entries()) {
					const packPending = join(outputDirectory, `.bundle-${index}.pending`);
					const game = yield* copyGameDirectoryFx({
						input,
						output: packPending,
					});
					if (packageIds.has(game.packageId)) {
						return yield* Effect.fail(
							new Error(`Duplicate bundled package ID: ${game.packageId}.`),
						);
					}
					packageIds.add(game.packageId);
					admitted.push({
						pending: packPending,
						target: join(
							outputDirectory,
							"pack",
							encodeGameProjectFileStemFn(game.packageId),
						),
					});
				}
				const target = join(outputDirectory, "default");
				// Join accepted publication I/O before cleanup; cancellation still stops the next slot.
				yield* fileSystem.rename(pending, target).pipe(Effect.uninterruptible);
				if (admitted.length > 0)
					yield* fileSystem
						.makeDirectory(join(outputDirectory, "pack"))
						.pipe(Effect.uninterruptible);
				for (const game of admitted)
					yield* fileSystem
						.rename(game.pending, game.target)
						.pipe(Effect.uninterruptible);
				return target;
			}),
		(_, exit) =>
			Exit.isFailure(exit)
				? fileSystem.remove(outputDirectory, {
						recursive: true,
						force: true,
					})
				: Effect.void,
	);
});
