import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { FileSystem, Effect, Exit } from "effect";
import { join } from "node:path";

export namespace stageBundledGamesFx {
	export interface Props {
		readonly source: string;
		readonly additional?: ReadonlyArray<string>;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly outputDirectory: string;
	}
}

/** Copies and admits every game before publication; failure clears the whole distribution. */
export const stageBundledGamesFx = Effect.fn("stageBundledGamesFx")(function* ({
	source,
	additional,
	runtime,
	outputDirectory,
}: stageBundledGamesFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.remove(outputDirectory, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(outputDirectory, {
		recursive: true,
	});
	const copyPendingFx = Effect.fn("stageBundledGamesFx.copyPendingFx")(function* (
		input: string,
		pending: string,
	) {
		yield* copyGameDirectoryFx({
			input,
			output: pending,
		});
		return yield* readGameDirectoryFx({
			input: pending,
			runtime,
		});
	});
	return yield* Effect.gen(function* () {
		const pending = join(outputDirectory, ".bundle.pending");
		const initial = yield* copyPendingFx(source, pending);
		const packageIds = new Set([
			initial.packageId,
		]);
		const admitted = [];
		for (const [index, input] of (additional ?? []).entries()) {
			const additionalPending = join(outputDirectory, `.bundle-${index}.pending`);
			const game = yield* copyPendingFx(input, additionalPending);
			if (packageIds.has(game.packageId)) {
				return yield* Effect.fail(
					new Error(`Duplicate bundled package ID: ${game.packageId}.`),
				);
			}
			packageIds.add(game.packageId);
			admitted.push({
				pending: additionalPending,
				target: join(
					outputDirectory,
					"additional",
					encodeGameProjectFileStemFn(game.packageId),
				),
			});
		}
		const target = join(outputDirectory, "default");
		yield* fileSystem.rename(pending, target);
		if (admitted.length > 0)
			yield* fileSystem.makeDirectory(join(outputDirectory, "additional"));
		for (const game of admitted) yield* fileSystem.rename(game.pending, game.target);
		return target;
	}).pipe(
		Effect.onExit((exit) =>
			Exit.isFailure(exit)
				? fileSystem
						.remove(outputDirectory, {
							recursive: true,
							force: true,
						})
						.pipe(
							Effect.andThen(
								fileSystem.makeDirectory(outputDirectory, {
									recursive: true,
								}),
							),
							Effect.orDie,
						)
				: Effect.void,
		),
	);
});
