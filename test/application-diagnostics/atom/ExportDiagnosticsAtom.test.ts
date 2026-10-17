import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const exportFx = vi.fn<() => Effect.Effect<boolean, unknown>>();
const registries: AtomRegistry.AtomRegistry[] = [];
const makeRegistryFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return {
		registry,
		releaseFn: registry.mount(ExportDiagnosticsAtom),
	};
};

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(DiagnosticsFiles, {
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
	it("keeps one admitted export across remounts and interrupts it on registry disposal", async () => {
		let interrupted = false;
		exportFx.mockReturnValue(
			Effect.never.pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						interrupted = true;
					}),
				),
			),
		);
		const { registry, releaseFn } = makeRegistryFn();
		registry.set(ExportDiagnosticsAtom, undefined);
		registry.set(ExportDiagnosticsAtom, undefined);
		await vi.waitFor(() => expect(exportFx).toHaveBeenCalledOnce());
		expect(registry.get(ExportDiagnosticsAtom)).toEqual({
			kind: "pending",
		});
		releaseFn();
		registry.mount(ExportDiagnosticsAtom);
		registry.set(ExportDiagnosticsAtom, undefined);
		expect(registry.get(ExportDiagnosticsAtom)).toEqual({
			kind: "pending",
		});
		expect(exportFx).toHaveBeenCalledOnce();
		registry.dispose();
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(registry.getNodes().size).toBe(0);
	});

	it("allows retry only after an isolated typed native failure", async () => {
		const error = new Error("Export rejected");
		exportFx.mockReturnValueOnce(Effect.fail(error)).mockReturnValue(Effect.succeed(false));
		const { registry } = makeRegistryFn();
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
		const { registry } = makeRegistryFn();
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
		const { registry } = makeRegistryFn();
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
