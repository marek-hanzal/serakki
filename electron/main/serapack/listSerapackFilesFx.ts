import { FileSystem } from "effect";
import { Effect } from "effect";
import { join } from "node:path";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { SerapackLimits } from "~shared/SerapackLimits";
import { ElectronMainError } from "../ElectronMainError";
import { readSerapackFileFx } from "./readSerapackFileFx";
import { withSerapackFileLockFx } from "./withSerapackFileLockFx";

const suffix = ".serapack";

export namespace listSerapackFilesFx {
	export interface Props {
		readonly root: string;
		readonly fileSystem: FileSystem.FileSystem;
		readonly maxCandidates?: number;
		readonly maxTotalBytes?: number;
		readonly requireCompleteScan?: boolean;
		readonly source: SerakkiElectronApi.SerapackFile["source"];
		readonly includeIcons?: boolean;
		readonly verifyProvenanceFx?: readSerapackFileFx.Props["verifyProvenanceFx"];
	}
}

/** Admits bounded source files by metadata identity; filenames only locate their bytes. */
export const listSerapackFilesFx = Effect.fn("listSerapackFilesFx")(
	({
		root,
		fileSystem,
		maxCandidates = SerapackLimits.maxCatalogCandidates / 2,
		maxTotalBytes = SerapackLimits.maxCatalogBytes / 2,
		source,
		requireCompleteScan = false,
		verifyProvenanceFx,
		includeIcons,
	}: listSerapackFilesFx.Props) =>
		Effect.gen(function* () {
			if (source === "user") {
				yield* fileSystem.makeDirectory(root, {
					recursive: true,
				});
			} else if (!(yield* fileSystem.exists(root))) {
				return [];
			}
			const entries = (yield* fileSystem.readDirectory(root))
				.filter((entry) => entry.endsWith(suffix))
				.sort();
			const files: SerakkiElectronApi.SerapackFile[] = [];
			let inspectedCandidates = 0;
			let totalBytes = 0;
			for (const entry of entries) {
				if (inspectedCandidates >= maxCandidates) {
					if (requireCompleteScan)
						return yield* Effect.fail(
							new Error(
								"The source candidate budget prevents proving current Serapack references.",
							),
						);
					break;
				}
				inspectedCandidates += 1;
				const readCandidateFx = (path: string) =>
					Effect.gen(function* () {
						const size = Number((yield* fileSystem.stat(path)).size);
						if (totalBytes + size > maxTotalBytes) return null;
						const file = yield* readSerapackFileFx({
							serapackPath: path,
							fileSystem,
							source,
							verifyProvenanceFx,
							includeIcon: includeIcons,
						});
						return file === null
							? null
							: {
									file,
									size,
								};
					});
				const requestedPath = join(root, entry);
				const candidateFx =
					source === "user"
						? withSerapackFileLockFx(
								{
									serapackPath: requestedPath,
									fileSystem,
								},
								readCandidateFx,
							)
						: readCandidateFx(requestedPath);
				const file = yield* requireCompleteScan
					? candidateFx
					: candidateFx.pipe(
							Effect.match({
								onFailure: () => null,
								onSuccess: (admitted) => admitted,
							}),
						);
				// Reclamation needs evidence of absence, which a partial or unreadable scan cannot provide.
				if (requireCompleteScan && file === null)
					return yield* Effect.fail(
						new Error(
							"The source byte budget or missing candidate prevents proving current Serapack references.",
						),
					);
				if (file !== null) {
					if (files.some(({ packageId }) => packageId === file.file.packageId)) {
						return yield* Effect.fail(
							new Error(
								`Multiple ${source} Serapacks declare package ${file.file.packageId}.`,
							),
						);
					}
					files.push(file.file);
					totalBytes += file.size;
				}
			}
			return files;
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ElectronMainError({
						operation: `list ${source} Serapacks`,
						cause,
					}),
			),
		),
);
