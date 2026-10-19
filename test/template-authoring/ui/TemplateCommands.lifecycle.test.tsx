// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Cause, Effect, Exit } from "effect";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useTemplateCommands } from "~/template-authoring/ui/useTemplateCommands";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./TemplateSectionBar.shortcuts.test/fixture";

vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const { RendererRuntime: runtime } =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		RendererRuntime: {
			contextEffect: runtime.contextEffect,
			runAtomCommandFx: runtime.runAtomCommandFx,
			runSyncExit: runtime.runSyncExit,
			runFork: runtime.runFork,
			installFx: runtime.installFx,
			dispose: runtime.dispose,
			runSync: runtime.runSync,
			runPromise: runtime.runPromise,
			runPromiseExit: vi.fn(runtime.runPromiseExit),
		},
	};
});
const lower = vi.hoisted(() => ({
	copyFx: vi.fn(),
	deleteFx: vi.fn(),
}));
vi.mock("~/template-authoring/fx/copyTemplateFx", () => ({
	copyTemplateFx: lower.copyFx,
}));
vi.mock("~/template-authoring/fx/deleteTemplateFx", () => ({
	deleteTemplateFx: lower.deleteFx,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (!projectId) throw Error("Missing project.");
		return useAtomValue(EditorProjectAtom(projectId));
	},
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
let current: useTemplateCommands.Output;
const Probe = () => {
	current = useTemplateCommands({
		project: useEditorProject(),
	});
	return null;
};
const pathFn = (id = "template-a", uid = "new", section = "general") =>
	`/desktop/studio/${id}/templates/${uid}/detail/${section}`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const mountFn = async (path = pathFn(), onErrorFn?: (error: unknown) => void) => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	lower.copyFx.mockReset().mockReturnValue(Effect.succeed("copied"));
	lower.deleteFx.mockReset().mockReturnValue(Effect.void);
	fixture = await createFixtureFn({
		initialPath: path,
		viewFn: () => <Probe />,
		onErrorFn,
	});
	return fixture;
};
it.each([
	"copy",
	"delete",
] as const)(
	"retires old %s callbacks across template/project and canonical replacement",
	async (command) => {
		const f = await mountFn(
			pathFn("template-a", "new", command === "delete" ? "delete" : "general"),
		);
		const oldFn = command === "copy" ? current.copyFn : current.deleteFn;
		await f.navigateFn(
			pathFn("template-a", "template.b", command === "delete" ? "delete" : "general"),
		);
		await act(async () => oldFn("new"));
		expect(lower.copyFx).not.toHaveBeenCalled();
		expect(lower.deleteFx).not.toHaveBeenCalled();
		const oldProjectFn = command === "copy" ? current.copyFn : current.deleteFn;
		await f.navigateFn(
			pathFn("template-b", "template.b", command === "delete" ? "delete" : "general"),
		);
		await act(async () => oldProjectFn("template.b"));
		expect(lower.copyFx).not.toHaveBeenCalled();
		expect(lower.deleteFx).not.toHaveBeenCalled();
		const staleFn = command === "copy" ? current.copyFn : current.deleteFn;
		const atom = EditorProjectAtom("template-b");
		const p = RendererAtomRegistry.get(atom);
		if (!p) throw Error("Missing canonical project.");
		await act(async () =>
			RendererAtomRegistry.set(atom, {
				replacement: {
					...p,
					revision: p.revision + 1,
				},
			}),
		);
		await act(async () => staleFn("template.b"));
		expect(lower.copyFx).not.toHaveBeenCalled();
		expect(lower.deleteFx).not.toHaveBeenCalled();
	},
);
it.each([
	"exit",
	"refresh",
] as const)("rejects same-turn commands and retired callbacks during %s", async (kind) => {
	const f = await mountFn();
	const oldFn = current.copyFn;
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementationOnce(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	await act(async () => {
		if (kind === "exit") f.exitFn();
		else f.refreshFn();
		await oldFn("new");
	});
	const before = lower.copyFx.mock.calls.length;
	await act(async () => gate.resolve());
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	await act(async () => oldFn("new"));
	expect(before).toBe(0);
	expect(lower.copyFx).not.toHaveBeenCalled();
});
it("settles accepted persistence without returning over a replacement route", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<string>();
	const settledFn = vi.fn();
	lower.copyFx.mockReturnValueOnce(
		Effect.promise(() => gate.promise).pipe(
			Effect.tap(() => Effect.sync(settledFn)),
			Effect.uninterruptible,
		),
	);
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.copyFn("new");
		await current.copyFn("new");
	});
	expect(lower.copyFx).toHaveBeenCalledOnce();
	await f.navigateFn(pathFn("template-b"));
	await act(async () => {
		gate.resolve("copied");
		await pending;
	});
	expect(settledFn).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe(pathFn("template-b"));
});
it("rejects a delayed return captured by history before a newer navigation", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<boolean>();
	const heldFn = vi.fn();
	const releaseFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (!nextLocation.pathname.includes("/copied/form/")) return false;
			heldFn();
			return gate.promise;
		},
	});
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.copyFn("new");
	});
	await vi.waitFor(() => expect(heldFn).toHaveBeenCalledOnce());
	await f.navigateFn(pathFn("template-b"));
	await act(async () => {
		gate.resolve(false);
		await pending;
	});
	expect(f.router.state.location.pathname).toBe(pathFn("template-b"));
	releaseFn();
});

const expected = new ProjectOperationError({
	reason: "invalid-config",
	message: "Rejected template write.",
});
it("keeps an expected command failure retryable", async () => {
	const f = await mountFn();
	lower.copyFx.mockReturnValueOnce(Effect.fail(expected));
	await act(async () => current.copyFn("new"));
	expect(current.error).toBe(expected.message);
	expect(current.pendingUid).toBeUndefined();
	await act(async () => current.copyFn("new"));
	expect(f.router.state.location.pathname).toContain("/copied/form/general");
});
it.each([
	Cause.die(new Error("defect")),
	Cause.interrupt(),
	Cause.combine(Cause.fail(expected), Cause.die("settlement")),
])("preserves the complete command Cause", async (cause) => {
	const caughtFn = vi.fn();
	await mountFn(pathFn(), caughtFn);
	lower.copyFx.mockReturnValueOnce(Effect.failCause(cause));
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await act(async () => current.copyFn("new"));
	expect(caughtFn).toHaveBeenCalled();
	expect(caughtFn.mock.calls.every(([error]) => error === cause)).toBe(true);
	diagnostic.mockRestore();
});
it.each([
	Cause.interrupt(),
	Cause.combine(Cause.fail(expected), Cause.die("retired")),
])("settles a retired command without changing successor state", async (cause) => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	lower.copyFx.mockReturnValueOnce(
		Effect.promise(() => gate.promise).pipe(
			Effect.andThen(Effect.failCause(cause)),
			Effect.uninterruptible,
		),
	);
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const execution = vi.mocked(RendererRuntime.runPromiseExit);
	execution.mockClear();
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.copyFn("new");
	});
	const commandExit = execution.mock.results.at(-1)?.value;
	await f.navigateFn(pathFn("template-b"));
	await act(async () => {
		gate.resolve();
		await pending;
	});
	expect(current.error).toBeUndefined();
	expect(current.pendingUid).toBeUndefined();
	if (Cause.hasInterruptsOnly(cause)) expect(diagnostic).not.toHaveBeenCalled();
	else {
		const exit = await commandExit;
		if (exit === undefined || !Exit.isFailure(exit)) throw Error("Expected command failure.");
		expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
			"Retired template command failed.",
			exit.cause,
		);
	}
});

it("keeps the accepted return after its own publication removes the source template", async () => {
	const f = await mountFn(pathFn("template-a", "new", "delete"));
	lower.deleteFx.mockReturnValueOnce(
		Effect.sync(() => {
			const atom = EditorProjectAtom("template-a");
			const p = RendererAtomRegistry.get(atom);
			if (!p) throw Error("Missing project.");
			RendererAtomRegistry.set(atom, {
				replacement: {
					...p,
					revision: p.revision + 1,
					config: {
						...p.config,
						templates: p.config.templates?.filter((t) => t.uid !== "new"),
					},
				},
			});
		}),
	);
	await act(async () => current.deleteFn("new"));
	expect(f.router.state.location.pathname).toBe("/desktop/studio/template-a/templates");
});
