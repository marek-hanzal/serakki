// @vitest-environment jsdom
import { Cause, Effect, Layer, ManagedRuntime } from "effect";
import { unzipSync } from "fflate";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { exportDiagnosticsBundleFx } from "~electron/main/diagnostics/exportDiagnosticsBundleFx";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";

const electron = vi.hoisted(() => ({
	showSaveDialog: vi.fn(),
}));
vi.mock("electron", () => ({
	dialog: {
		showSaveDialog: electron.showSaveDialog,
	},
}));

let runtime: ManagedRuntime.ManagedRuntime<ApplicationDiagnostics, never>;
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSyncExit: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runSyncExit(effect),
		runPromiseExit: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runPromiseExit(effect),
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const nativeExportFn = vi.fn<() => Promise<boolean>>();
const logFx = vi.fn<ApplicationDiagnostics["writeApplicationLogFx"]>();
const consoleErrorFn = vi.fn<typeof console.error>();
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let directory: string;

beforeEach(async () => {
	vi.spyOn(console, "error").mockImplementation(consoleErrorFn);
	directory = await mkdtemp(join(tmpdir(), "serakki-fatal-export-"));
	logFx.mockReturnValue(Effect.void);
	runtime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.effect(
				DiagnosticsFiles,
				createElectronDiagnosticsFilesFx(() => ({
					openDirectoryFn: async () => {},
					exportFn: nativeExportFn,
				})),
			),
			Layer.succeed(ApplicationDiagnostics, {
				writeApplicationLogFx: logFx,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
		),
	);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	await runtime.dispose();
	await rm(directory, {
		recursive: true,
		force: true,
	});
	vi.resetAllMocks();
});

const exportButtonFn = () => {
	const button = host.querySelector<HTMLButtonElement>('[data-action="export diagnostics"]');
	if (button === null) throw new Error("Missing fatal diagnostics export.");
	return button;
};

it("exports a real support ZIP from the fatal screen without menu or Atom providers", async () => {
	const selection = Promise.withResolvers<{
		canceled: boolean;
		filePath: string;
	}>();
	electron.showSaveDialog.mockReturnValue(selection.promise);
	nativeExportFn.mockImplementation(() =>
		Effect.runPromise(
			exportDiagnosticsBundleFx({
				client: {
					withActiveFx: (operation) => operation,
				},
				diagnostics: {
					readLastGameFx: Effect.succeed({
						packageId: "failed-game",
						contentHash: "a".repeat(64),
						version: "1.0.0",
						serakki: "0.5.1",
					}),
					snapshotFx: Effect.succeed([
						{
							name: "support.md",
							bytes: new TextEncoder().encode("fatal support log"),
						},
					]),
				},
				display: {
					width: 1920,
					height: 1080,
					scaleFactor: 2,
				},
				saves: {
					snapshotFx: () =>
						Effect.succeed([
							{
								slot: "current",
								savedAt: 1,
								bytes: new Uint8Array([
									7,
									8,
								]),
							},
						]),
				},
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked native dialog only receives its parent identity.
				window: {} as exportDiagnosticsBundleFx.Props["window"],
			}),
		),
	);
	await act(async () => root.render(<RootFatalErrorView error="failed session" />));
	await act(async () => {
		exportButtonFn().click();
		exportButtonFn().click();
	});
	expect(nativeExportFn).toHaveBeenCalledOnce();
	expect(exportButtonFn().disabled).toBe(true);
	// The native request survives replacement of the error and its event handlers.
	await act(async () => root.render(<RootFatalErrorView error="replacement failure" />));
	expect(exportButtonFn().disabled).toBe(true);
	const target = join(directory, "diagnostics.zip");
	await act(async () => {
		selection.resolve({
			canceled: false,
			filePath: target,
		});
		await nativeExportFn.mock.results[0]?.value;
	});
	expect(exportButtonFn().disabled).toBe(false);
	const archive = unzipSync(new Uint8Array(await readFile(target)));
	expect(Object.keys(archive).sort()).toEqual([
		"diagnostics/support.md",
		"manifest.json",
		"saves/failed-game/current.serasave",
	]);
	expect(new TextDecoder().decode(archive["diagnostics/support.md"])).toBe("fatal support log");
	expect(archive["saves/failed-game/current.serasave"]).toEqual(
		new Uint8Array([
			7,
			8,
		]),
	);
	expect(JSON.parse(new TextDecoder().decode(archive["manifest.json"]))).toMatchObject({
		lastPlayed: {
			packageId: "failed-game",
		},
		directoryBytesIncluded: false,
	});
});

it("allows retry after cancellation and reports a native failure without breaking Close", async () => {
	const closeFn = vi.fn();
	const failure = new Error("disk rejected /Users/synthetic/private-project");
	nativeExportFn
		.mockResolvedValueOnce(false)
		.mockRejectedValueOnce(failure)
		.mockResolvedValue(true);
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="fatal"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => exportButtonFn().click());
	expect(exportButtonFn().disabled).toBe(false);
	expect(logFx).toHaveBeenCalledTimes(1);
	await act(async () => exportButtonFn().click());
	expect(exportButtonFn().disabled).toBe(false);
	expect(host.textContent).toContain("Could not export diagnostics.");
	expect(host.textContent).not.toContain(failure.message);
	expect(logFx).toHaveBeenLastCalledWith(
		expect.objectContaining({
			level: "error",
			message: "Could not export diagnostics",
			body: expect.stringContaining(failure.message),
		}),
	);
	await act(async () => exportButtonFn().click());
	expect(host.textContent).not.toContain("Could not export diagnostics.");
	expect(nativeExportFn).toHaveBeenCalledTimes(3);
	await act(async () =>
		host.querySelector<HTMLButtonElement>('[data-action="close serakki"]')?.click(),
	);
	await act(async () => exportButtonFn().click());
	expect(closeFn).toHaveBeenCalledOnce();
	expect(nativeExportFn).toHaveBeenCalledTimes(3);
	expect(consoleErrorFn.mock.calls.every((args) => args.length === 1)).toBe(true);
});

it("retains late export failure evidence after Close and unmount even when logging fails", async () => {
	const request = Promise.withResolvers<boolean>();
	const closeFn = vi.fn();
	nativeExportFn.mockReturnValue(request.promise);
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="fatal"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => exportButtonFn().click());
	await act(async () =>
		host.querySelector<HTMLButtonElement>('[data-action="close serakki"]')?.click(),
	);
	expect(closeFn).toHaveBeenCalledOnce();
	await act(async () => root.render(null));
	logFx.mockReturnValue(Effect.failCause(Cause.die("log unavailable")));
	await act(async () => {
		request.reject(new Error("late export failure"));
		await vi.waitFor(() => expect(logFx).toHaveBeenCalledTimes(2));
	});
	expect(logFx).toHaveBeenLastCalledWith(
		expect.objectContaining({
			message: "Could not export diagnostics",
			body: expect.stringContaining("late export failure"),
		}),
	);
	expect(consoleErrorFn).toHaveBeenCalledWith(
		"Serakki could not record the diagnostics failure.",
	);
	expect(consoleErrorFn.mock.calls.every((args) => args.length === 1)).toBe(true);
});
