// @vitest-environment jsdom
import { Cause, Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";

let runtime: ManagedRuntime.ManagedRuntime<ApplicationDiagnostics, never>;
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runSync(effect),
		runPromise: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runPromise(effect),
		runSyncExit: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runSyncExit(effect),
		runPromiseExit: vi.fn((effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			runtime.runPromiseExit(effect),
		),
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const openFx = vi.fn<() => Effect.Effect<void, unknown>>();
const exportFx = vi.fn<() => Effect.Effect<boolean, unknown>>();
const logFx = vi.fn<ApplicationDiagnostics["writeApplicationLogFx"]>();
const diagnostic = vi.fn<typeof console.error>();
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
	vi.spyOn(console, "error").mockImplementation(diagnostic);
	openFx.mockReturnValue(Effect.void);
	exportFx.mockReturnValue(Effect.succeed(false));
	logFx.mockReturnValue(Effect.void);
	runtime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(DiagnosticsFiles, {
				openDirectoryFx: Effect.suspend(() => openFx()),
				exportFx: Effect.suspend(() => exportFx()),
			}),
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
	vi.clearAllMocks();
});
const clickFn = (action: string) => {
	const button = host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
	if (button === null) throw new Error(`Missing ${action}.`);
	button.click();
};

it("keeps Close usable when host acquisition or fatal log delivery fails", async () => {
	const closeFn = vi.fn();
	const logCause = Cause.die(new Error("log defect"));
	logFx.mockReturnValue(Effect.failCause(logCause));
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="failed session"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => clickFn("close serakki"));
	expect(closeFn).toHaveBeenCalledOnce();

	await act(async () => root.render(null));
	await runtime.dispose();
	const hostFailure = new Error("host acquisition defect");
	runtime = ManagedRuntime.make(Layer.effect(ApplicationDiagnostics, Effect.die(hostFailure)));
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error={hostFailure}
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => clickFn("close serakki"));
	expect(closeFn).toHaveBeenCalledTimes(2);
	expect(diagnostic.mock.calls.every((args) => args.length === 1)).toBe(true);
});
