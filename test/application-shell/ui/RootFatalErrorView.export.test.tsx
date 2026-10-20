// @vitest-environment jsdom
import { Cause, Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";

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

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(consoleErrorFn);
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
	vi.resetAllMocks();
});

const exportButtonFn = () => {
	const button = host.querySelector<HTMLButtonElement>('[data-action="export diagnostics"]');
	if (button === null) throw new Error("Missing fatal diagnostics export.");
	return button;
};

it("holds one providerless native export across fatal error replacement", async () => {
	const selection = Promise.withResolvers<boolean>();
	nativeExportFn.mockReturnValue(selection.promise);
	await act(async () => root.render(<RootFatalErrorView error="failed session" />));
	await act(async () => {
		exportButtonFn().click();
		exportButtonFn().click();
	});
	expect(nativeExportFn).toHaveBeenCalledOnce();
	expect(exportButtonFn().disabled).toBe(true);
	await act(async () => root.render(<RootFatalErrorView error="replacement failure" />));
	await act(async () => exportButtonFn().click());
	expect(nativeExportFn).toHaveBeenCalledOnce();
	expect(exportButtonFn().disabled).toBe(true);
	await act(async () => {
		selection.resolve(true);
		await nativeExportFn.mock.results[0]?.value;
	});
	expect(exportButtonFn().disabled).toBe(false);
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
