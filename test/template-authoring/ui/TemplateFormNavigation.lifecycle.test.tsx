// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useTemplateFormNavigation } from "~/template-authoring/ui/useTemplateFormNavigation";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./TemplateSectionBar.shortcuts.test/fixture";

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
let current: useTemplateFormNavigation.Output;
const Probe = ({ mode }: { readonly mode: "detail" | "form" | "new" | "list" }) => {
	const project = useEditorProject();
	const { templateUid, sectionId } = useParams({
		strict: false,
	});
	current = useTemplateFormNavigation({
		template:
			mode === "new"
				? undefined
				: project.config.templates?.find((t) => t.uid === templateUid),
		section: sectionId === "board" ? "board" : "general",
	});
	return null;
};
const pathFn = (id = "template-a", uid = "new", section = "general") =>
	`/desktop/studio/${id}/templates/${uid}/form/${section}`;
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
const mountFn = async (path = pathFn()) => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	fixture = await createFixtureFn({
		initialPath: path,
		viewFn: (mode) => <Probe mode={mode} />,
	});
	return fixture;
};
it.each([
	"exit",
	"refresh",
] as const)("retires Saved and Discard callbacks during %s", async (kind) => {
	const f = await mountFn();
	const old = current;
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
		await old.onSavedFn("new");
		await old.discardFn(false);
	});
	const before = f.router.state.location.pathname;
	await act(async () => gate.resolve());
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	await act(async () => {
		await old.onSavedFn("new");
		await old.discardFn(false);
	});
	expect(before).toBe(pathFn());
	expect(f.router.state.location.pathname).toBe(pathFn());
});
it("keeps a deliberate discard through its own dirty prompt and rejects old identity callbacks", async () => {
	const f = await mountFn();
	let dirty = true;
	const unregisterFn = f.unsaved.registerFn("probe", {
		isDirtyFn: () => dirty,
		isValidFn: () => true,
		ownsRouteFn: () => false,
		discardFn: () => {
			dirty = false;
		},
		saveFn: async () => true,
	});
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.discardFn(false);
	});
	expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => {
		await f.unsaved.decideFn("discard");
		await pending;
	});
	expect(f.router.state.location.pathname).toBe(
		"/desktop/studio/template-a/templates/new/detail/general",
	);
	unregisterFn();
	await f.navigateFn(pathFn());
	const old = current;
	await f.navigateFn(pathFn("template-b", "template.b"));
	await act(async () => {
		await old.onSavedFn("new");
		await old.discardFn(false);
	});
	expect(f.router.state.location.pathname).toBe(pathFn("template-b", "template.b"));
});
it("cancels a Saved return waiting in native history after a newer route wins", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<boolean>();
	const heldFn = vi.fn();
	const releaseFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (!nextLocation.pathname.includes("/detail/")) return false;
			heldFn();
			return gate.promise;
		},
	});
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.onSavedFn("new");
	});
	await vi.waitFor(() => expect(heldFn).toHaveBeenCalledOnce());
	await f.navigateFn(pathFn("template-b", "template.b"));
	await act(async () => {
		gate.resolve(false);
		await pending;
	});
	expect(f.router.state.location.pathname).toBe(pathFn("template-b", "template.b"));
	releaseFn();
});
