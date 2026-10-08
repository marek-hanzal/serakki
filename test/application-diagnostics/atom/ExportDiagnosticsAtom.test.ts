import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const exportFx = vi.fn<() => Effect.Effect<boolean, unknown>>();
const registries: AtomRegistry.AtomRegistry[] = [];
const makeRegistryFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	registry.mount(ExportDiagnosticsAtom);
	return registry;
};

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
				openDirectoryFx: Effect.void,
				exportFx: Effect.suspend(() => exportFx()),
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	exportFx.mockReset();
});

describe("diagnostics export Cause admission", () => {
	it("allows retry only after an isolated typed native failure", async () => {
		const error = new Error("Export rejected");
		exportFx.mockReturnValueOnce(Effect.fail(error)).mockReturnValue(Effect.succeed(false));
		const registry = makeRegistryFn();
		registry.set(ExportDiagnosticsAtom, undefined);
		await vi.waitFor(() =>
			expect(registry.get(ExportDiagnosticsAtom)).toEqual({
				kind: "error",
				error,
			}),
		);
		registry.set(ExportDiagnosticsAtom, undefined);
		await vi.waitFor(() =>
			expect(registry.get(ExportDiagnosticsAtom)).toEqual({
				kind: "idle",
			}),
		);
		expect(exportFx).toHaveBeenCalledTimes(2);
	});

	it.each([
		Cause.die(new Error("Export defect")),
		Cause.combine(
			Cause.fail(new Error("Export rejected")),
			Cause.die(new Error("Export defect")),
		),
		Cause.combine(Cause.fail(new Error("Export rejected")), Cause.interrupt()),
	])("retains a fatal Cause and refuses reopening export admission: %s", async (cause) => {
		exportFx.mockReturnValue(Effect.failCause(cause));
		const registry = makeRegistryFn();
		registry.set(ExportDiagnosticsAtom, undefined);
		await vi.waitFor(() =>
			expect(registry.get(ExportDiagnosticsAtom)).toEqual({
				kind: "fatal",
				cause,
			}),
		);
		registry.set(ExportDiagnosticsAtom, undefined);
		expect(exportFx).toHaveBeenCalledOnce();
	});

	it("keeps pure interruption pending rather than reopening admission", async () => {
		exportFx.mockReturnValue(Effect.interrupt);
		const registry = makeRegistryFn();
		registry.set(ExportDiagnosticsAtom, undefined);
		await vi.waitFor(() => expect(exportFx).toHaveBeenCalledOnce());
		await RendererRuntime.runPromise(Effect.yieldNow);
		expect(registry.get(ExportDiagnosticsAtom)).toEqual({
			kind: "pending",
		});
		registry.set(ExportDiagnosticsAtom, undefined);
		expect(exportFx).toHaveBeenCalledOnce();
	});
});
