import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { admitSerapackFileFx } from "~/serapack-admission/fx/admitSerapackFileFx";
import { FileSystem, Effect, Exit } from "effect";
import { basename, join } from "node:path";

export namespace stageBundledSerapackFx {
	export interface Props {
		readonly source: string;
		readonly additional?: ReadonlyArray<string>;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly outputDirectory: string;
	}
}

/** Admits the default and additional archives before publication; failure clears the whole distribution. */
export const stageBundledSerapackFx = Effect.fn("stageBundledSerapackFx")(function* ({
	source,
	additional,
	runtime,
	outputDirectory,
}: stageBundledSerapackFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.remove(outputDirectory, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(outputDirectory, {
		recursive: true,
	});
	const admitPendingFx = Effect.fn("stageBundledSerapackFx.admitPendingFx")(function* (
		input: string,
		pending: string,
	) {
		yield* fileSystem.copyFile(input, pending);
		const { config } = yield* admitSerapackFileFx({
			serapackPath: pending,
			runtime,
		});
		return config.meta.id;
	});
	const pending = join(outputDirectory, ".bundle.pending");
	return yield* Effect.gen(function* () {
		const defaultId = yield* admitPendingFx(source, pending);
		const packageIds = new Set([
			defaultId,
		]);
		const filenames = new Set([
			"game.serapack",
		]);
		const admitted = [];
		for (const [index, input] of (additional ?? []).entries()) {
			const filename = basename(input);
			if (!filename.endsWith(".serapack") || filename === ".serapack") {
				return yield* Effect.fail(
					new Error(`Additional bundle must be a named Serapack: ${filename}.`),
				);
			}
			// Reserved and additional targets must stay distinct on case-insensitive filesystems.
			const filenameKey = filename.toLowerCase();
			if (filenames.has(filenameKey)) {
				return yield* Effect.fail(
					new Error(`Duplicate or reserved bundled filename: ${filename}.`),
				);
			}
			filenames.add(filenameKey);
			const additionalPending = join(outputDirectory, `.bundle-${index}.pending`);
			const packageId = yield* admitPendingFx(input, additionalPending);
			if (packageIds.has(packageId)) {
				return yield* Effect.fail(new Error(`Duplicate bundled package ID: ${packageId}.`));
			}
			packageIds.add(packageId);
			admitted.push({
				pending: additionalPending,
				target: join(outputDirectory, filename),
			});
		}
		const target = join(outputDirectory, "game.serapack");
		yield* fileSystem.rename(pending, target);
		for (const additionalFile of admitted) {
			yield* fileSystem.rename(additionalFile.pending, additionalFile.target);
		}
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
