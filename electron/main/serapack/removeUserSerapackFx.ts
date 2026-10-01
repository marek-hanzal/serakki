import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import { ElectronMainError } from "../ElectronMainError";
import { resolveSerapackFileFx } from "./resolveSerapackFileFx";
import { readSerapackFileFx } from "./readSerapackFileFx";
import { withSerapackFileLockFx } from "./withSerapackFileLockFx";

export namespace removeUserSerapackFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem: FileSystem.FileSystem;
		readonly packageId: string;
	}
}

/** Removes only the user copy so a bundled package with the same ID becomes visible again. */
export const removeUserSerapackFx = Effect.fn("removeUserSerapackFx")(
	({ root, fileSystem, packageId }: removeUserSerapackFx.Props) =>
		Effect.gen(function* () {
			const file = yield* resolveSerapackFileFx({
				root,
				fileSystem,
				packageId,
				source: "user",
			});
			if (file === null) return;
			const path = join(root, file.filename);
			yield* fileSystem.makeDirectory(root, {
				recursive: true,
			});
			yield* withSerapackFileLockFx(
				{
					serapackPath: path,
					fileSystem,
				},
				(canonicalPath) =>
					Effect.gen(function* () {
						const current = yield* readSerapackFileFx({
							serapackPath: canonicalPath,
							fileSystem,
							source: "user",
						});
						if (current === null) return;
						if (current.packageId !== packageId) {
							return yield* Effect.fail(
								new Error(
									"The removal target now belongs to a different Serapack.",
								),
							);
						}
						yield* fileSystem.remove(canonicalPath, {
							force: true,
						});
					}),
			);
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ElectronMainError({
						operation: "remove user Serapack",
						cause,
					}),
			),
		),
);
