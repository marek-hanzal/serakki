// @vitest-environment jsdom
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const lower = vi.hoisted(() => ({
	exportFx: vi.fn<(projectId: string) => Effect.Effect<null, ProjectRepositoryError>>(),
}));
vi.mock("~/project-authoring/fx/createElectronEditorProjectTransferFx", async () => {
	const { Effect } = await import("effect");
	return {
		createElectronEditorProjectTransferFx: () =>
			Effect.succeed({
				exportJsonDirectoryFx: lower.exportFx,
			}),
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const { RendererRuntime: runtime } =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	const wrapped: typeof runtime = Object.create(runtime);
	Object.defineProperty(wrapped, "runAtomCommandFx", {
		value: vi.fn(runtime.runAtomCommandFx),
	});
	return {
		RendererRuntime: wrapped,
	};
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => {
	lower.exportFx.mockReset();
	vi.mocked(RendererRuntime.runAtomCommandFx).mockClear();
});
const composite = Cause.combine(
	Cause.fail(
		new ProjectRepositoryError({
			operation: "export-json-directory",
			message: "Rejected.",
		}),
	),
	Cause.die(new Error("Export defect")),
);
const exportFn = (host: HTMLElement) => {
	const button = host.querySelector<HTMLButtonElement>('[data-ui="EditorProjectExport"]');
	if (button === null) throw new Error("Missing Export.");
	button.click();
};
it.each([
	Cause.die(new Error("Export defect")),
	Cause.interrupt(),
	composite,
])("preserves the whole transfer Cause at its current UI lease: %s", async (cause) => {
	lower.exportFx.mockReturnValue(Effect.failCause(cause));
	const caughtFn = vi.fn();
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const f = await mountIdentityRenameFn("success", {
		onErrorFn: caughtFn,
	});
	try {
		await act(async () => exportFn(f.host));
		expect(caughtFn).toHaveBeenCalledWith(cause);
	} finally {
		await f.unmountFn();
		diagnostic.mockRestore();
	}
});

it.each([
	Cause.interrupt(),
	composite,
])(
	"settles a retired transfer without contaminating new controls and reports only unexpected Cause: %s",
	async (cause) => {
		const gate = Promise.withResolvers<void>();
		lower.exportFx.mockReturnValue(
			Effect.promise(() => gate.promise).pipe(Effect.andThen(Effect.failCause(cause))),
		);
		const f = await mountIdentityRenameFn();
		const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
		try {
			await act(async () => exportFn(f.host));
			await act(async () =>
				f.replaceProjectFn({
					...f.project,
				}),
			);
			await act(async () => gate.resolve());
			expect(f.host.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
			if (Cause.hasInterruptsOnly(cause)) expect(diagnostic).not.toHaveBeenCalled();
			else
				expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
					"Retired project source export failed.",
					cause,
				);
		} finally {
			gate.resolve();
			await f.unmountFn();
			diagnostic.mockRestore();
		}
	},
);

// A bridge defect is a process fail-stop; no successor UI is mounted after this boundary.
it("preserves a fatal command-bridge Cause outside the request's transfer Exit", async () => {
	lower.exportFx.mockReturnValue(Effect.succeed(null));
	const cause = Cause.die(new Error("Command bridge defect"));
	const caughtFn = vi.fn();
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const f = await mountIdentityRenameFn("success", {
		onErrorFn: caughtFn,
	});
	vi.mocked(RendererRuntime.runAtomCommandFx).mockReturnValueOnce(Effect.failCause(cause));
	try {
		await act(async () => exportFn(f.host));
		expect(caughtFn).toHaveBeenCalledWith(cause);
		expect(lower.exportFx).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
		diagnostic.mockRestore();
	}
});
