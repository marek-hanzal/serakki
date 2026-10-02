import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { admitSerapackRuntimeFx } from "~/serapack-admission/fx/admitSerapackRuntimeFx";
import type { SerapackProvenanceSchema } from "~/serapack-artifact/schema/SerapackProvenanceSchema";
import { FileSystem, Effect, Exit } from "effect";
import { basename, join } from "node:path";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { readSerapackFileConfigFx } from "~/serapack-artifact/fx/readSerapackFileConfigFx";
import { verifySerapackFileProvenanceWithFx } from "~/serapack-artifact/fx/verifySerapackFileProvenanceFx";
import trustedRoot from "~/serapack-artifact/constant/trusted-root.json";

export namespace stageBundledSerapackFx {
	export interface Props {
		readonly source: string;
		readonly additional?: ReadonlyArray<string>;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly outputDirectory: string;
		readonly expectedProvenance: SerapackProvenanceSchema.Type["type"];
		readonly channel: verifySerapackFileProvenanceWithFx.Props["channel"];
	}
}

/** Admits the default and additional archives before publication; failure clears the whole distribution. */
export const stageBundledSerapackFx = Effect.fn("stageBundledSerapackFx")(function* ({
	source,
	additional,
	runtime,
	outputDirectory,
	expectedProvenance,
	channel,
}: stageBundledSerapackFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.remove(outputDirectory, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(outputDirectory, {
		recursive: true,
	});
	if (expectedProvenance === "official" && channel === null) {
		return yield* Effect.fail(
			new Error("Official staging requires a configured release channel."),
		);
	}
	const admitPendingFx = Effect.fn("stageBundledSerapackFx.admitPendingFx")(function* (
		input: string,
		pending: string,
	) {
		yield* fileSystem.copyFile(input, pending);
		const layout = yield* readSerapackFileLayoutFx(pending);
		const config = yield* readSerapackFileConfigFx(layout);
		yield* admitSerapackRuntimeFx(runtime, config.meta.runtime);
		const provenance = yield* verifySerapackFileProvenanceWithFx({
			layout,
			channel,
			trustedRoot,
		});
		if (provenance.type !== expectedProvenance) {
			return yield* Effect.fail(
				new Error(
					`Expected ${expectedProvenance} bundled Serapack, received ${provenance.type}.`,
				),
			);
		}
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
			if (filenames.has(filename)) {
				return yield* Effect.fail(
					new Error(`Duplicate or reserved bundled filename: ${filename}.`),
				);
			}
			filenames.add(filename);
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
