// @vitest-environment jsdom
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";
import { useRootFatalErrorController } from "~/application-shell/ui/useRootFatalErrorController";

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
	expect(diagnostic).toHaveBeenCalledWith("Serakki could not record the fatal error.");
	expect(logFx).toHaveBeenCalledWith(
		expect.objectContaining({
			body: expect.stringContaining("failed session"),
		}),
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
	expect(host.querySelector('[data-action="open diagnostics folder"]')).toBeNull();
	expect(host.querySelector('[data-action="export diagnostics"]')).toBeNull();
	await act(async () => clickFn("close serakki"));
	expect(closeFn).toHaveBeenCalledTimes(2);
	expect(diagnostic.mock.calls.every((args) => args.length === 1)).toBe(true);
});

it("holds one accepted native request across error replacement and logs its exact late Cause after unmount", async () => {
	const settled = Promise.withResolvers<void>();
	const cause = Cause.combine(
		Cause.fail("native failure /Users/synthetic/private-project"),
		Cause.combine(Cause.die(new Error("native defect")), Cause.interrupt()),
	);
	openFx.mockReturnValue(
		Effect.promise(() => settled.promise).pipe(Effect.andThen(Effect.failCause(cause))),
	);
	const closeFn = vi.fn();
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="first"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => {
		clickFn("open diagnostics folder");
		clickFn("open diagnostics folder");
	});
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="replacement"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => clickFn("open diagnostics folder"));
	expect(openFx).toHaveBeenCalledOnce();
	expect(logFx.mock.calls.map(([record]) => record.body)).toEqual([
		expect.stringContaining("first"),
		expect.stringContaining("replacement"),
	]);
	await act(async () => {
		clickFn("close serakki");
		clickFn("close serakki");
		clickFn("open diagnostics folder");
	});
	expect(closeFn).toHaveBeenCalledOnce();
	await act(async () => root.render(null));
	await act(async () => {
		settled.resolve();
		await vi.waitFor(() => expect(logFx).toHaveBeenCalledTimes(3));
	});
	const exit = await vi.mocked(RendererRuntime.runPromiseExit).mock.results[0]?.value;
	if (exit === undefined || !Exit.isFailure(exit))
		throw new Error("Missing native failure Exit.");
	expect(logFx).toHaveBeenLastCalledWith({
		level: "error",
		message: "Could not open diagnostics",
		body: formatApplicationDiagnosticTextFn({
			value: exit.cause,
			prefix: "Boundary: renderer diagnostics",
		}),
	});
	expect(diagnostic).toHaveBeenCalledWith("Serakki could not open diagnostics.");
	expect(diagnostic.mock.calls.every((args) => args.length === 1)).toBe(true);
	expect(openFx).toHaveBeenCalledOnce();
});

it("retires cached controls on replacement and unmount while allowing another open after settlement", async () => {
	const outputs: useRootFatalErrorController.Output[] = [];
	const Probe = (props: useRootFatalErrorController.Props) => {
		outputs.push(useRootFatalErrorController(props));
		return null;
	};
	const oldCloseFn = vi.fn();
	const closeFn = vi.fn();
	await act(async () =>
		root.render(
			<Probe
				error="first"
				onCloseFn={oldCloseFn}
			/>,
		),
	);
	const old = outputs.at(-1);
	await act(async () =>
		root.render(
			<Probe
				error="replacement"
				onCloseFn={closeFn}
			/>,
		),
	);
	const current = outputs.at(-1);
	await act(async () => {
		old?.openDiagnosticsFn();
		old?.exportDiagnosticsFn();
		old?.closeFn?.();
		current?.openDiagnosticsFn();
	});
	expect(oldCloseFn).not.toHaveBeenCalled();
	expect(exportFx).not.toHaveBeenCalled();
	expect(openFx).toHaveBeenCalledOnce();
	await act(async () => current?.openDiagnosticsFn());
	expect(openFx).toHaveBeenCalledTimes(2);
	await act(async () => root.render(null));
	await act(async () => {
		current?.openDiagnosticsFn();
		current?.exportDiagnosticsFn();
		current?.closeFn?.();
	});
	expect(closeFn).not.toHaveBeenCalled();
	expect(exportFx).not.toHaveBeenCalled();
	expect(openFx).toHaveBeenCalledTimes(2);
});

it("keeps Close terminal when the same fatal screen republishes its inline callback", async () => {
	const closeFn = vi.fn();
	const replacementCloseFn = vi.fn();
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="fatal session"
				onCloseFn={closeFn}
			/>,
		),
	);
	await act(async () => clickFn("close serakki"));
	await act(async () =>
		root.render(
			<RootFatalErrorView
				error="fatal session"
				onCloseFn={replacementCloseFn}
			/>,
		),
	);
	await act(async () => {
		clickFn("close serakki");
		clickFn("open diagnostics folder");
		clickFn("export diagnostics");
	});
	expect(closeFn).toHaveBeenCalledOnce();
	expect(replacementCloseFn).not.toHaveBeenCalled();
	expect(openFx).not.toHaveBeenCalled();
	expect(exportFx).not.toHaveBeenCalled();
});
