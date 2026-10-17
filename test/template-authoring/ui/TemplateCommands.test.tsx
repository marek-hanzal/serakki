// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Layer } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { useTemplateCommands } from "~/template-authoring/ui/useTemplateCommands";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => {
	const write: {
		current?: Effect.Effect<unknown, unknown>;
	} = {};
	const project: {
		current?: ProjectPayloadSchema.Type;
	} = {};
	return {
		write,
		project,
		writeFn: vi.fn(),
		navigateFn: vi.fn().mockResolvedValue(undefined),
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const { RendererRuntime: runtime } =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		RendererRuntime: {
			installFx: runtime.installFx,
			dispose: runtime.dispose,
			runSync: runtime.runSync,
			runPromiseExit: vi.fn(runtime.runPromiseExit),
		},
	};
});
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => state.navigateFn,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project.current,
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesRegistration: () => undefined,
}));
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (input: unknown) =>
		Effect.suspend(() => {
			state.writeFn(input);
			return state.write.current ?? Effect.void;
		}),
}));

const project = ProjectPayloadSchema.parse({
	projectId: "project",
	title: editorTestConfig.meta.title,
	config: {
		...editorTestConfig,
		templates: [
			...(editorTestConfig.templates ?? []),
			{
				uid: "unused",
				title: "Unused",
				width: 2,
				height: 2,
				board: [],
			},
		],
	},
	version: {
		major: 1,
		minor: 0,
	},
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	resources: [],
});
const template = project.config.templates!.at(-1)!;
let commands: useTemplateCommands.Output;
let form: ReturnType<typeof useTemplateFormController>;
const Surface = ({ mode }: { mode: "copy" | "delete" | "save" }) => {
	commands = useTemplateCommands({
		project,
	});
	form = useTemplateFormController({
		template,
		onSavedFn: state.navigateFn,
	});
	return <span>{mode === "save" ? form.error : commands.error}</span>;
};
class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
let root: Root;
let container: HTMLDivElement;
const caughtFn = vi.fn();
beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(RuntimeIdentityFx, Effect.succeed("selected-copy-id")),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
beforeEach(() => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	state.project.current = project;
	state.write.current = undefined;
	state.writeFn.mockClear();
	state.navigateFn.mockClear();
	caughtFn.mockClear();
	vi.mocked(RendererRuntime.runPromiseExit).mockClear();
	container = document.createElement("div");
	root = createRoot(container, {
		onCaughtError: caughtFn,
	});
});
afterEach(async () => {
	await act(async () => root.unmount());
	vi.restoreAllMocks();
});
const mountFn = async (mode: "copy" | "delete" | "save") =>
	act(async () =>
		root.render(
			<FailureBoundary>
				<Surface mode={mode} />
			</FailureBoundary>,
		),
	);
const submitFn = (mode: "copy" | "delete" | "save") => {
	if (mode === "save") return form.saveFn();
	if (mode === "copy") return commands.copyFn(template.uid);
	return commands.deleteFn(template.uid);
};
const expected = new ProjectOperationError({
	reason: "invalid-config",
	message: "Cannot save this template.",
});

it.each([
	"copy",
	"delete",
	"save",
] as const)("keeps an isolated typed %s failure recoverable", async (mode) => {
	state.write.current = Effect.fail(expected);
	await mountFn(mode);
	await act(async () => {
		await submitFn(mode);
	});
	expect(container.textContent).toContain(expected.message);
	expect(caughtFn).not.toHaveBeenCalled();
	expect(state.navigateFn).not.toHaveBeenCalled();
});

it.each(
	(
		[
			"copy",
			"delete",
			"save",
		] as const
	).flatMap((mode) => [
		{
			mode,
			cause: Cause.die(new Error("Template defect")),
		},
		{
			mode,
			cause: Cause.fail(new Error("Unexpected Board publication failure")),
		},
		{
			mode,
			cause: Cause.interrupt(),
		},
		{
			mode,
			cause: Cause.combine(Cause.fail(expected), Cause.die(new Error("Settlement defect"))),
		},
	]),
)("preserves exact nonrecoverable Cause for $mode", async ({ mode, cause }) => {
	state.write.current = Effect.failCause(cause);
	const execution = vi.mocked(RendererRuntime.runPromiseExit);
	await mountFn(mode);
	await act(async () => {
		await submitFn(mode);
	});
	expect(caughtFn).toHaveBeenCalledOnce();
	const exit = await execution.mock.results.at(-1)?.value;
	if (exit === undefined || !Exit.isFailure(exit)) throw new Error("Expected execution failure.");
	expect(caughtFn.mock.calls[0][0]).toBe(exit.cause);
	expect(container.firstChild).toBeNull();
	expect(state.navigateFn).not.toHaveBeenCalled();
});

it("claims admission synchronously, borrows host identity and settles an admitted copy after retirement", async () => {
	const settled = vi.fn();
	const gate = Effect.runSync(Deferred.make<void>());
	state.write.current = Deferred.await(gate).pipe(
		Effect.tap(() => Effect.sync(settled)),
		Effect.uninterruptible,
	);
	await mountFn("copy");
	let pending!: Promise<void>;
	await act(async () => {
		pending = commands.copyFn(template.uid);
		await commands.copyFn(template.uid);
	});
	expect(state.writeFn).toHaveBeenCalledOnce();
	expect(state.writeFn.mock.calls[0][0].config.templates.at(-1).uid).toBe("selected-copy-id");
	await act(async () => root.render(null));
	Effect.runSync(Deferred.succeed(gate, undefined));
	await act(async () => {
		await pending;
	});
	expect(settled).toHaveBeenCalledOnce();
	expect(state.navigateFn).not.toHaveBeenCalled();
});

it("claims one draft save and reports its exact nonrecoverable Cause after retirement", async () => {
	const gate = Effect.runSync(Deferred.make<void>());
	const cause = Cause.combine(
		Cause.fail(expected),
		Cause.die(new Error("Retired settlement defect")),
	);
	state.write.current = Deferred.await(gate).pipe(
		Effect.andThen(Effect.failCause(cause)),
		Effect.uninterruptible,
	);
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await mountFn("save");
	let pending!: Promise<boolean>;
	await act(async () => {
		pending = form.saveFn();
		expect(await form.saveFn()).toBe(false);
	});
	expect(state.writeFn).toHaveBeenCalledOnce();
	expect(form.saving).toBe(true);
	await act(async () => root.render(null));
	Effect.runSync(Deferred.succeed(gate, undefined));
	await act(async () => {
		expect(await pending).toBe(false);
	});
	const exit = await vi.mocked(RendererRuntime.runPromiseExit).mock.results.at(-1)?.value;
	if (exit === undefined || !Exit.isFailure(exit)) throw new Error("Expected execution failure.");
	expect(diagnostic).toHaveBeenCalledExactlyOnceWith("Retired template save failed.", exit.cause);
	expect(state.navigateFn).not.toHaveBeenCalled();
});
