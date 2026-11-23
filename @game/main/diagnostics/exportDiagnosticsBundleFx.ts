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
		/** The last game the renderer opened this run; without it the archive carries no saves. */
		readonly game?: Game;
		readonly window: BrowserWindow;
	}

	export interface Game {
		readonly packageId: string;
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

/** Zips the already support-safe diagnostics plus, when supplied, the saves of the open game. */
export const exportDiagnosticsBundleFx = Effect.fn("exportDiagnosticsBundleFx")(
	({ client, diagnostics, display, game, window }: exportDiagnosticsBundleFx.Props) =>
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
					const diagnosticFiles = yield* diagnostics.snapshotFx;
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
					if (game !== undefined) {
						const directory = encodeGameProjectFileStemFn(game.packageId);
						for (const save of yield* game.saves.snapshotFx({
							packageId: game.packageId,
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
						...(game === undefined
							? {}
							: {
									packageId: game.packageId,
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
