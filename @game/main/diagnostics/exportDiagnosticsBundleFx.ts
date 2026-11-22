import { type BrowserWindow, dialog } from "electron";
import { Clock, Effect } from "effect";
import { zip, type AsyncZippable } from "fflate";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { rename, rm, writeFile } from "node:fs/promises";
import { arch, release } from "node:os";
import { basename, dirname, join } from "node:path";

import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import type { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";

export namespace exportDiagnosticsBundleFx {
	export interface Display {
		readonly width: number;
		readonly height: number;
		readonly scaleFactor: number;
	}

	export interface Props {
		readonly client: NativeClientAdmission;
		readonly diagnostics: Pick<DiagnosticLog, "snapshotFx">;
		readonly display: Display;
		/** The last played game and its saves; an application without player saves omits both from the archive. */
		readonly lastGame?: LastGame;
		readonly window: BrowserWindow;
	}

	export interface LastGame {
		readonly readFx: DiagnosticLog["readLastGameFx"];
		readonly saves: Pick<FilesystemGameSaveFiles, "snapshotFx">;
	}
}

const encoder = new TextEncoder();

const zipFilesFx = (files: AsyncZippable) =>
	Effect.callback<Uint8Array, unknown>((resumeFn) => {
		try {
			const terminateFn = zip(
				files,
				{
					level: 6,
				},
				(error, bytes) =>
					resumeFn(error === null ? Effect.succeed(bytes) : Effect.fail(error)),
			);
			return Effect.sync(terminateFn);
		} catch (cause) {
			resumeFn(Effect.fail(cause));
		}
	});

/** Zips the already support-safe diagnostics plus, when supplied, saves for the last played game. */
export const exportDiagnosticsBundleFx = Effect.fn("exportDiagnosticsBundleFx")(
	({ client, diagnostics, display, lastGame, window }: exportDiagnosticsBundleFx.Props) =>
		Effect.gen(function* () {
			const exportedAt = new Date(yield* Clock.currentTimeMillis);
			const selection = yield* Effect.promise(() =>
				dialog.showSaveDialog(window, {
					title: "Save diagnostics",
					buttonLabel: "Save diagnostics",
					defaultPath: `serakki-diagnostics-${exportedAt.toISOString().slice(0, 10)}.zip`,
					filters: [
						{
							name: "ZIP archive",
							extensions: [
								"zip",
							],
						},
					],
				}),
			);
			if (selection.canceled || selection.filePath === undefined) return false;
			return yield* client.withActiveFx(
				Effect.gen(function* () {
					const [lastPlayed, diagnosticFiles] = yield* Effect.all(
						[
							lastGame?.readFx ?? Effect.succeed(null),
							diagnostics.snapshotFx,
						] as const,
						{
							concurrency: "unbounded",
						},
					);
					const archive: AsyncZippable = Object.fromEntries(
						diagnosticFiles.map((file) => [
							`diagnostics/${file.name}`,
							file.bytes,
						]),
					);
					const saveFiles: Array<{
						readonly path: string;
						readonly savedAt: string;
						readonly slot: string;
					}> = [];
					if (lastGame !== undefined && lastPlayed !== null) {
						const directory = encodeGameProjectFileStemFn(lastPlayed.packageId);
						for (const save of yield* lastGame.saves.snapshotFx({
							packageId: lastPlayed.packageId,
						})) {
							const path = `saves/${directory}/${save.slot}.serasave`;
							archive[path] = save.bytes;
							saveFiles.push({
								path,
								savedAt: new Date(save.savedAt).toISOString(),
								slot: save.slot,
							});
						}
					}
					const manifest = {
						exportedAt: exportedAt.toISOString(),
						applicationVersion: SerakkiAppVersion,
						system: {
							platform: process.platform,
							architecture: arch(),
							release: release(),
							display,
						},
						...(lastGame === undefined
							? {}
							: {
									lastPlayed,
									saves: saveFiles,
								}),
						directoryBytesIncluded: false,
						files: [
							...Object.keys(archive),
							"manifest.json",
						].sort(),
					};
					archive["manifest.json"] = encoder.encode(
						`${JSON.stringify(manifest, null, 2)}\n`,
					);

					const bytes = yield* zipFilesFx(archive);
					const target = selection.filePath;
					const pending = join(
						dirname(target),
						`.${basename(target)}.${yield* (yield* RuntimeIdentityFx)}.pending`,
					);
					yield* Effect.tryPromise({
						try: async () => {
							await writeFile(pending, bytes);
							await rename(pending, target);
						},
						catch: (cause) => cause,
					}).pipe(
						// Once native artifact writing starts, join publication before staging cleanup.
						Effect.uninterruptible,
						Effect.ensuring(
							Effect.tryPromise({
								try: () =>
									rm(pending, {
										force: true,
									}),
								catch: (cause) => cause,
							}).pipe(Effect.ignore),
						),
					);
					return true;
				}),
			);
		}),
);
