import { Effect, FileSystem } from "effect";
import { join } from "node:path";

import type { GameIncidentWrite } from "~electron/contract/incident/GameIncidentWrite";
import { GameIncidentFiles } from "~shared/GameIncidentMetadata";
import { resolveSerapackFileFx } from "../serapack/resolveSerapackFileFx";
import { withSerapackFileLockFx } from "../serapack/withSerapackFileLockFx";
import { readSerapackFileConfigFx } from "~/serapack-artifact/fx/readSerapackFileConfigFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";

export namespace writeLatestGameIncidentFx {
	export interface Props {
		readonly bundledSerapacksRoot: string;
		readonly incidentsRoot: string;
		readonly incident: GameIncidentWrite;
		readonly userSerapacksRoot: string;
	}
}

/** Overwrites the one disposable failed-session environment exposed to local tooling. */
export const writeLatestGameIncidentFx = Effect.fn("writeLatestGameIncidentFx")(
	({
		bundledSerapacksRoot,
		incidentsRoot,
		incident,
		userSerapacksRoot,
	}: writeLatestGameIncidentFx.Props) =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const root =
				incident.serapack.source === "bundled" ? bundledSerapacksRoot : userSerapacksRoot;
			const file = yield* resolveSerapackFileFx({
				root,
				packageId: incident.serapack.packageId,
				source: incident.serapack.source,
				fileSystem,
			});
			if (file === null)
				return yield* Effect.fail(
					new Error("The incident Serapack is no longer available."),
				);
			const archiveFx = (serapackPath: string) =>
				Effect.scoped(
					Effect.gen(function* () {
						const directory = join(incidentsRoot, GameIncidentFiles.directory);
						yield* fileSystem.makeDirectory(directory, {
							recursive: true,
						});
						const pendingRoot = yield* fileSystem.makeTempDirectoryScoped({
							directory,
							prefix: ".incident-",
						});
						const pending = join(pendingRoot, GameIncidentFiles.serapack);
						// Verify the copied snapshot so an uncoordinated source replacement cannot archive different bytes.
						yield* fileSystem.copyFile(serapackPath, pending);
						const layout = yield* readSerapackFileLayoutFx(pending);
						const config = yield* readSerapackFileConfigFx(layout);
						if (
							layout.contentHash !== incident.serapack.contentHash ||
							config.meta.id !== incident.serapack.packageId
						) {
							return yield* Effect.fail(
								new Error(
									"The installed Serapack changed before its incident could be archived.",
								),
							);
						}
						yield* fileSystem.rename(
							pending,
							join(directory, GameIncidentFiles.serapack),
						);
						yield* fileSystem.remove(join(directory, "diagnostics.jsonl"), {
							force: true,
						});
						yield* fileSystem.writeFile(
							join(directory, GameIncidentFiles.save),
							incident.saveBytes,
						);
						yield* fileSystem.writeFileString(
							join(directory, GameIncidentFiles.incident),
							incident.text.incident,
						);
						yield* fileSystem.writeFileString(
							join(directory, GameIncidentFiles.failure),
							incident.text.failure,
						);
						yield* fileSystem.writeFileString(
							join(directory, GameIncidentFiles.history),
							incident.text.history,
						);
						yield* fileSystem.writeFileString(
							join(directory, GameIncidentFiles.runtimeState),
							incident.text.runtimeState,
						);
					}),
				);
			const serapackPath = join(root, file.filename);
			yield* incident.serapack.source === "user"
				? withSerapackFileLockFx(
						{
							serapackPath,
							fileSystem,
						},
						archiveFx,
					)
				: archiveFx(serapackPath);
		}),
);
