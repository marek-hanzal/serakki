// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./TemplateSectionBar.shortcuts.test/fixture";
const lower = vi.hoisted(() => ({
	writeFn: vi.fn(),
}));
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: unknown) => Effect.sync(() => lower.writeFn(props)),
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
let current: useTemplateFormController.Output;
const savedFn = vi.fn();
const Probe = () => {
	const p = useEditorProject();
	const { templateUid } = useParams({
		strict: false,
	});
	current = useTemplateFormController({
		template: p.config.templates?.find((t) => t.uid === templateUid),
		onSavedFn: savedFn,
	});
	return null;
};
const pathFn = (id = "template-a", uid = "new") =>
	`/desktop/studio/${id}/templates/${uid}/form/general`;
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
const mountFn = async () => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	lower.writeFn.mockClear();
	savedFn.mockClear();
	fixture = await createFixtureFn({
		initialPath: pathFn(),
		viewFn: () => <Probe />,
	});
	return fixture;
};
it.each([
	"exit",
	"refresh",
] as const)("rejects Template Save and old field callbacks during %s", async (kind) => {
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
	let admitted: boolean | undefined;
	await act(async () => {
		if (kind === "exit") f.exitFn();
		else f.refreshFn();
		old.setValueFn({
			...old.value,
			title: "Old field",
		});
		admitted = await old.saveFn();
	});
	const before = current.value.title;
	await act(async () => gate.resolve());
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	expect(admitted).toBe(false);
	expect(before).not.toBe("Old field");
	expect(lower.writeFn).not.toHaveBeenCalled();
	await act(async () => {
		expect(await old.saveFn()).toBe(false);
	});
	expect(lower.writeFn).not.toHaveBeenCalled();
});
it("allows registered draft Save during the deliberate Exit prompt", async () => {
	const f = await mountFn();
	await act(async () =>
		current.setValueFn({
			...current.value,
			title: "Preserved draft",
		}),
	);
	await act(async () => f.exitFn());
	expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => {
		await f.unsaved.decideFn("save");
	});
	expect(lower.writeFn).toHaveBeenCalledOnce();
	expect(
		lower.writeFn.mock.calls[0][0].config.templates.some(
			(t: { title: string }) => t.title === "Preserved draft",
		),
	).toBe(true);
	expect(savedFn).not.toHaveBeenCalled();
	await vi.waitFor(() => expect(f.leaveFn).toHaveBeenCalledOnce());
});
