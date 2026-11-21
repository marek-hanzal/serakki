// long-file: 360 lines; exportDiagnosticsBundleFx scenarios sharing one mocked dialog, fflate and fs boundary: interruption and cleanup settlement, bundle contents, and the no-play and cancel paths.
import { Clock, Effect, Fiber } from "effect";
import { unzipSync, zip, type FlateCallback } from "fflate";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";
import { z } from "zod";

const electron = vi.hoisted(() => ({
	showSaveDialog: vi.fn(),
}));

vi.mock("electron", () => ({
	dialog: {
		showSaveDialog: electron.showSaveDialog,
	},
}));

vi.mock("fflate", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("fflate")>();
	return {
		...original,
		zip: vi.fn(original.zip),
	};
});

vi.mock("node:fs/promises", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("node:fs/promises")>();
	return {
		...original,
		writeFile: vi.fn(original.writeFile),
		rm: vi.fn(original.rm),
	};
});

import { exportDiagnosticsBundleFx } from "~electron/main/diagnostics/exportDiagnosticsBundleFx";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";

const temporaryDirectories: string[] = [];
const nativeFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const emptyExportProps = {
	client: {
		withActiveFx: (operation) => operation,
	},
	diagnostics: {
		readLastGameFx: Effect.succeed(null),
		snapshotFx: Effect.succeed([]),
	},
	display: {
		width: 1,
		height: 1,
		scaleFactor: 1,
	},
	saves: {
		snapshotFx: () => Effect.succeed([]),
	},
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked native dialog only receives its parent identity.
	window: {} as BrowserWindow,
} satisfies exportDiagnosticsBundleFx.Props;

afterEach(async () => {
	for (const directory of temporaryDirectories.splice(0))
		await rm(directory, {
			recursive: true,
			force: true,
		});
	vi.clearAllMocks();
});

describe("exportDiagnosticsBundleFx", () => {
	it("joins an accepted native artifact write before interruption and staging cleanup settle", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-support-export-"));
		temporaryDirectories.push(root);
		const target = join(root, "support.zip");
		electron.showSaveDialog.mockResolvedValue({
			canceled: false,
			filePath: target,
		});
		let writeStartedFn: (() => void) | undefined;
		let finishWriteFn: (() => void) | undefined;
		const started = new Promise<void>((resolveFn) => {
			writeStartedFn = resolveFn;
		});
		vi.mocked(writeFile).mockImplementationOnce(async (...args) => {
			writeStartedFn?.();
			await new Promise<void>((resolveFn) => {
				finishWriteFn = resolveFn;
			});
			await nativeFs.writeFile(...args);
		});
		const fiber = Effect.runFork(exportDiagnosticsBundleFx(emptyExportProps));
		await started;
		let settled = false;
		const interrupted = Effect.runPromise(Fiber.interrupt(fiber)).then(() => {
			settled = true;
		});
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		expect(settled).toBe(false);
		expect(rm).not.toHaveBeenCalled();
		finishWriteFn?.();
		await interrupted;
		expect(await readdir(root)).toEqual([
			"support.zip",
		]);
		expect(rm).toHaveBeenCalledOnce();
	});

	it("keeps accepted export success and write failure when best-effort cleanup is rejected", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-support-export-"));
		temporaryDirectories.push(root);
		const target = join(root, "support.zip");
		electron.showSaveDialog.mockResolvedValue({
			canceled: false,
			filePath: target,
		});
		vi.mocked(rm).mockRejectedValueOnce(new Error("cleanup denied"));
		await expect(Effect.runPromise(exportDiagnosticsBundleFx(emptyExportProps))).resolves.toBe(
			true,
		);
		expect(await readFile(target)).not.toHaveLength(0);
		const writeFailure = new Error("native write rejected");
		vi.mocked(writeFile).mockRejectedValueOnce(writeFailure);
		vi.mocked(rm).mockRejectedValueOnce(new Error("cleanup denied"));
		await expect(Effect.runPromise(exportDiagnosticsBundleFx(emptyExportProps))).rejects.toBe(
			writeFailure,
		);
	});

	it("terminates compression on interruption and ignores its late completion", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-support-export-"));
		temporaryDirectories.push(root);
		electron.showSaveDialog.mockResolvedValue({
			canceled: false,
			filePath: join(root, "support.zip"),
		});
		let reportZipFn: FlateCallback | undefined;
		let reportStartedFn: (() => void) | undefined;
		const started = new Promise<void>((resolveFn) => {
			reportStartedFn = resolveFn;
		});
		const terminateFn = vi.fn();
		vi.mocked(zip).mockImplementationOnce((...args) => {
			const callbackFn = args.at(-1);
			if (typeof callbackFn !== "function") throw new Error("Expected compression callback.");
			reportZipFn = callbackFn;
			reportStartedFn?.();
			return terminateFn;
		});
		const exporting = Effect.runFork(
			exportDiagnosticsBundleFx({
				client: {
					withActiveFx: (operation) => operation,
				},
				diagnostics: {
					readLastGameFx: Effect.succeed(null),
					snapshotFx: Effect.succeed([]),
				},
				display: {
					width: 1,
					height: 1,
					scaleFactor: 1,
				},
				saves: {
					snapshotFx: () => Effect.succeed([]),
				},
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked native dialog only receives its parent identity.
				window: {} as BrowserWindow,
			}),
		);
		await started;
		await Effect.runPromise(Fiber.interrupt(exporting));
		expect(terminateFn).toHaveBeenCalledOnce();
		reportZipFn?.(
			null,
			new Uint8Array([
				1,
			]),
		);
		expect(await readdir(root)).toEqual([]);
		expect(terminateFn).toHaveBeenCalledOnce();
	});

	it("zips support logs and last-played saves without a GameDirectory", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-support-export-"));
		temporaryDirectories.push(root);
		const target = join(root, "support.zip");
		electron.showSaveDialog.mockResolvedValue({
			canceled: false,
			filePath: target,
		});
		const snapshotSave = vi.fn(() =>
			Effect.succeed([
				{
					slot: "current" as const,
					savedAt: 1,
					bytes: new Uint8Array([
						7,
						8,
					]),
				},
			]),
		);
		const saves = {
			readFx: () => Effect.succeed(null),
			writeFx: () => Effect.void,
			clearFx: () => Effect.void,
			listFx: () => Effect.succeed([]),
			restoreFx: () => Effect.void,
			snapshotFx: snapshotSave,
		} satisfies FilesystemGameSaveFiles;
		const diagnostics = {
			readLastGameFx: Effect.succeed({
				packageId: "played-game",
				contentHash: "a".repeat(64),
				version: "1.0.0",
				serakki: "0.5.1",
			}),
			snapshotFx: Effect.succeed([
				{
					name: "support.md",
					bytes: new TextEncoder().encode("support-ready log"),
				},
			]),
		} satisfies Pick<DiagnosticLog, "readLastGameFx" | "snapshotFx">;

		const clock = Effect.runSync(Clock.Clock);
		const exportedAtMs = 1_000;
		await expect(
			Effect.runPromise(
				exportDiagnosticsBundleFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					diagnostics,
					display: {
						width: 1920,
						height: 1080,
						scaleFactor: 2,
					},
					saves,
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked native dialog only receives its parent identity; a real BrowserWindow is unavailable in this headless test.
					window: {} as BrowserWindow,
				}).pipe(
					Effect.provideService(Clock.Clock, {
						monotonicTimeNanos: clock.monotonicTimeNanos,
						monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
						currentTimeNanos: clock.currentTimeNanos,
						currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
						sleep: (duration) => clock.sleep(duration),
						currentTimeMillis: Effect.succeed(exportedAtMs),
						currentTimeMillisUnsafe: () => exportedAtMs,
					}),
				),
			),
		).resolves.toBe(true);

		const archive = unzipSync(new Uint8Array(await readFile(target)));
		expect(Object.keys(archive).sort()).toEqual([
			"diagnostics/support.md",
			"manifest.json",
			"saves/played-game/current.serasave",
		]);
		expect(Object.keys(archive).some((name) => name.endsWith(".directory"))).toBe(false);
		expect(snapshotSave).toHaveBeenCalledWith({
			packageId: "played-game",
		});
		const manifest = z
			.object({
				exportedAt: z.string(),
				lastPlayed: z.unknown(),
				saves: z.array(z.unknown()),
				directoryBytesIncluded: z.boolean(),
			})
			.parse(JSON.parse(new TextDecoder().decode(archive["manifest.json"])));
		expect(manifest.exportedAt).toBe(new Date(exportedAtMs).toISOString());
		expect(manifest.lastPlayed).toEqual({
			packageId: "played-game",
			contentHash: "a".repeat(64),
			version: "1.0.0",
			serakki: "0.5.1",
		});
		expect(manifest.saves).toEqual([
			{
				path: "saves/played-game/current.serasave",
				savedAt: new Date(1).toISOString(),
				slot: "current",
			},
		]);
		expect(manifest.directoryBytesIncluded).toBe(false);
	});

	it("does not read saves when no game has been played", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-support-export-"));
		temporaryDirectories.push(root);
		electron.showSaveDialog.mockResolvedValue({
			canceled: false,
			filePath: join(root, "support.zip"),
		});
		const snapshotSave = vi.fn(() => Effect.die("save requested without game identity"));
		await Effect.runPromise(
			exportDiagnosticsBundleFx({
				client: {
					withActiveFx: (operation) => operation,
				},
				diagnostics: {
					readLastGameFx: Effect.succeed(null),
					snapshotFx: Effect.succeed([]),
				} satisfies Pick<DiagnosticLog, "readLastGameFx" | "snapshotFx">,
				display: {
					width: 1,
					height: 1,
					scaleFactor: 1,
				},
				saves: {
					snapshotFx: snapshotSave,
				} satisfies Pick<FilesystemGameSaveFiles, "snapshotFx">,
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked native dialog only receives its parent identity; a real BrowserWindow is unavailable in this headless test.
				window: {} as BrowserWindow,
			}),
		);
		expect(snapshotSave).not.toHaveBeenCalled();
	});

	it("does not read or write anything after the native dialog is canceled", async () => {
		electron.showSaveDialog.mockResolvedValue({
			canceled: true,
		});
		const readLastGameFx = vi.fn(() => Effect.succeed(null));
		const snapshotFx = vi.fn(() => Effect.succeed([]));

		await expect(
			Effect.runPromise(
				exportDiagnosticsBundleFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					diagnostics: {
						readLastGameFx: Effect.suspend(readLastGameFx),
						snapshotFx: Effect.suspend(snapshotFx),
					} satisfies Pick<DiagnosticLog, "readLastGameFx" | "snapshotFx">,
					display: {
						width: 1,
						height: 1,
						scaleFactor: 1,
					},
					saves: {
						snapshotFx,
					},
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: The canceled mocked dialog never uses its parent; a real BrowserWindow is unavailable in this headless test.
					window: {} as BrowserWindow,
				}),
			),
		).resolves.toBe(false);
		expect(readLastGameFx).not.toHaveBeenCalled();
		expect(snapshotFx).not.toHaveBeenCalled();
	});
});
