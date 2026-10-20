// @vitest-environment jsdom
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { act, type ComponentProps } from "react";
import { afterAll, beforeAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { EditorDraftConflictDialog } from "~/authoring-session/ui/EditorDraftConflictDialog";
import type { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import type { EditorTextControl } from "~/editor-control/ui/EditorTextControl";
import type { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import type { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { mountFormFn, projectFn, template } from "./TemplatePublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		page?: ComponentProps<typeof EditorFormSectionPage>;
		title?: ComponentProps<typeof EditorTextControl>;
		numbers: Map<string, ComponentProps<typeof EditorNumberControl>>;
		board?: ComponentProps<typeof BoardGrid>;
	} = {
		numbers: new Map(),
	};
	return state;
});
vi.mock("~/editor-control/ui/EditorFormSectionPage", () => ({
	EditorFormSectionPage: (props: ComponentProps<typeof EditorFormSectionPage>) => {
		controls.page = props;
		return (
			<>
				<EditorDraftConflictDialog confirmation={props.confirmation} />
				{props.notice}
				{props.children}
			</>
		);
	},
}));
vi.mock("~/editor-control/ui/EditorTextControl", () => ({
	EditorTextControl: (props: ComponentProps<typeof EditorTextControl>) => {
		controls.title = props;
		return null;
	},
}));

vi.mock("~/editor-control/ui/EditorNumberControl", () => ({
	EditorNumberControl: (props: ComponentProps<typeof EditorNumberControl>) => {
		controls.numbers.set(props.label, props);
		return null;
	},
}));
vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: (props: ComponentProps<typeof BoardGrid>) => {
		controls.board = props;
		return null;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFormFn>> | undefined;
beforeEach(() => {
	controls.page = undefined;
	controls.title = undefined;
	controls.board = undefined;
	controls.numbers.clear();
});
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});
const pageFn = () => {
	if (controls.page === undefined) throw new Error("Missing form actions.");
	return controls.page;
};
const editTitleFn = async (title: string) => {
	if (controls.title === undefined) throw new Error("Missing title control.");
	const control = controls.title;
	await act(async () => control.onChangeFn(title));
};
const editDraftFn = async () => {
	if (fixture === undefined) throw new Error("Missing mounted form.");
	await editTitleFn("Local title");
	await act(async () => controls.numbers.get("Width")?.onChangeFn(4));
	await act(async () => controls.numbers.get("Height")?.onChangeFn(3));
	await fixture.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable Board.");
	await act(async () =>
		board.onCellsChangeFn([
			{
				itemUid: "water",
				x: 3,
				y: 2,
			},
		]),
	);
};
const expectDraftFn = () => {
	expect(controls.title?.value).toBe("Local title");
	expect(controls.numbers.get("Width")?.value).toBe(4);
	expect(controls.numbers.get("Height")?.value).toBe(3);
	expect(controls.board?.cells).toEqual([
		{
			itemUid: "water",
			x: 3,
			y: 2,
		},
	]);
};

it("retains dirty values and route ownership after an external delete, rejects save, and closes only on explicit discard", async () => {
	fixture = await mountFormFn();
	await editDraftFn();
	await fixture.publishFn(projectFn(2, []));
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expect(fixture.host.querySelector('[data-ui="TemplateForm"]')).not.toBeNull();
	expect(fixture.host.querySelector('[data-ui="TemplateDeletedNotice"]')).not.toBeNull();
	const before = fixture.router.state.location.pathname;
	await act(async () => expect(await pageFn().saveFn()).toBe(false));
	expect(pageFn().error).toContain("This template was deleted");
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expect(fixture.router.state.location.pathname).toBe(before);
	// The retained session must still own both section leaves under the existing UID.
	expect(
		await fixture.owner.requestLeaveFn({
			routeId: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
			fullPath: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
			params: {
				projectId: "template-publication",
				templateUid: "template",
				sectionId: "board",
			},
			pathname: before,
			search: {},
		}),
	).toBe(true);
	await fixture.sectionFn("general");
	expectDraftFn();
	let leaving: Promise<void> | undefined;
	await act(async () => {
		leaving = pageFn().discardFn();
	});
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => {
		await fixture?.owner.decideFn("cancel");
		await leaving;
	});
	expectDraftFn();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await act(async () => {
		leaving = pageFn().discardFn();
	});
	await act(async () => {
		await fixture?.owner.decideFn("discard");
		await leaving;
	});
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/template-publication/templates",
	);
});

it("retains a dirty same-UID draft and its original revision when an external update is published", async () => {
	fixture = await mountFormFn();
	await editDraftFn();
	await fixture.publishFn(
		projectFn(2, [
			{
				...template,
				title: "Remote title",
				width: 2,
				board: [],
			},
		]),
	);
	await fixture.sectionFn("general");
	expectDraftFn();
	let saving: Promise<boolean> | undefined;
	await act(async () => {
		saving = pageFn().saveFn();
	});
	const cancel = fixture.host.querySelector<HTMLButtonElement>(
		'[data-ui="EditorDraftConflictDialog"] button',
	);
	if (cancel === null) throw new Error("Missing conflict confirmation.");
	await act(async () => cancel.click());
	expect(await saving).toBe(false);
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expectDraftFn();
});

it("lets a pristine deleted template disappear and never seeds an unknown existing UID as new", async () => {
	fixture = await mountFormFn();
	await fixture.publishFn(projectFn(2, []));
	expect(fixture.host.querySelector('[data-ui="TemplateForm"]')).toBeNull();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	for (const templateUid of [
		"unknown",
		"new",
	]) {
		await act(async () =>
			fixture?.router.navigate({
				href: `/desktop/studio/template-publication/templates/${templateUid}/form/general`,
			}),
		);
		expect(fixture.host.querySelector('[data-ui="TemplateForm"]')).toBeNull();
	}
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
});

it("discards the retained draft and remounts from disk on explicit same-marker hard Refresh", async () => {
	fixture = await mountFormFn();
	await editDraftFn();
	fixture.setRepositoryFn(
		projectFn(1, [
			{
				...template,
				title: "Disk title",
				width: 2,
				board: [],
			},
		]),
	);
	await act(async () =>
		RendererRuntime.runPromise(
			refreshEditorProjectFx({
				projectId: "template-publication",
				isNavigationPendingFn: () => false,
			}).pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		),
	);
	expect(RendererAtomRegistry.get(fixture.epochAtom)).toBe(1);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(controls.board?.cells).toEqual([]);
	await fixture.sectionFn("general");
	expect(controls.title?.value).toBe("Disk title");
	expect(controls.numbers.get("Width")?.value).toBe(2);
});

it("confirms a template write against fresh config while preserving an externally added peer", async () => {
	fixture = await mountFormFn();
	await editTitleFn("Local title");
	await fixture.publishFn(
		projectFn(2, [
			template,
			{
				...template,
				uid: "peer",
				title: "Agent peer",
			},
		]),
	);
	const leaving = fixture.owner.requestLeaveFn();
	await vi.waitFor(() => expect(fixture?.owner.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => {
		void fixture?.owner.decideFn("save");
	});
	const save = Array.from(
		fixture.host.querySelectorAll<HTMLButtonElement>(
			'[data-ui="EditorDraftConflictDialog"] button',
		),
	).find((button) => button.textContent === "Save");
	if (save === undefined) throw new Error("Missing conflict Save.");
	await act(async () => save.click());
	expect(await leaving).toBe(true);
	expect(fixture.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			config: expect.objectContaining({
				templates: [
					expect.objectContaining({
						uid: "template",
						title: "Local title",
					}),
					expect.objectContaining({
						uid: "peer",
						title: "Agent peer",
					}),
				],
			}),
		}),
	);
});

it("keeps the draft when a fresh repository read discovers deletion before publication", async () => {
	fixture = await mountFormFn();
	await editTitleFn("Local title");
	fixture.setRepositoryFn(projectFn(2, []));
	await act(async () => expect(await pageFn().saveFn()).toBe(false));
	expect(pageFn().error).toContain("deleted");
	expect(controls.title?.value).toBe("Local title");
	expect(fixture.host.querySelector('[data-ui="EditorDraftConflictDialog"]')).toBeNull();
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
});

it("edits and saves an accepted 43-column board through its existing template form", async () => {
	fixture = await mountFormFn({
		project: projectFn(1, [
			{
				...template,
				width: 43,
			},
		]),
	});
	await fixture.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable 43-column Board.");
	expect(board.width).toBe(43);
	await act(async () =>
		board.onCellsChangeFn([
			{
				itemUid: "water",
				x: 42,
				y: 1,
			},
		]),
	);
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	expect(fixture.replaceConfigFn).toHaveBeenCalledWith(
		expect.objectContaining({
			config: expect.objectContaining({
				templates: [
					{
						...template,
						width: 43,
						board: [
							{
								itemUid: "water",
								x: 42,
								y: 1,
							},
						],
					},
				],
			}),
		}),
	);
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/template-publication/templates/template/detail/board",
	);
});

it("edits UID new separately from creation and retains a fresh draft across its section routes", async () => {
	const existing = {
		...template,
		uid: "new",
		title: "Existing new",
	};
	fixture = await mountFormFn({
		templateUid: "new",
		project: projectFn(1, [
			existing,
		]),
	});
	expect(controls.title?.value).toBe("Existing new");
	await editTitleFn("Edited new");
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	const edited = {
		...existing,
		title: "Edited new",
	};
	expect(fixture.replaceConfigFn.mock.lastCall?.[0].config.templates).toEqual([
		edited,
	]);
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/template-publication/templates/new/detail/general",
	);
	await act(async () =>
		fixture?.router.navigate({
			href: "/desktop/studio/template-publication/templates/new/general",
		}),
	);
	expect(controls.title?.value).toBe("");
	await editDraftFn();
	expect(
		await fixture.owner.requestLeaveFn({
			routeId: "/desktop/studio/$projectId/templates/new/$sectionId",
			fullPath: "/desktop/studio/$projectId/templates/new/$sectionId",
			params: {
				projectId: "template-publication",
				sectionId: "general",
			},
			pathname: "/desktop/studio/template-publication/templates/new/general",
			search: {},
		}),
	).toBe(true);
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
	await fixture.sectionFn("general");
	expectDraftFn();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	const saved = fixture.replaceConfigFn.mock.lastCall?.[0].config.templates;
	const created = saved?.[1];
	if (created === undefined) throw new Error("Missing saved new template.");
	expect(saved).toHaveLength(2);
	expect(saved?.[0]).toEqual(edited);
	expect(created).toMatchObject({
		title: "Local title",
		width: 4,
		height: 3,
		board: controls.board?.cells,
	});
	expect(created.uid).not.toBe("new");
	expect(fixture.router.state.location.pathname).toBe(
		`/desktop/studio/template-publication/templates/${created.uid}/detail/general`,
	);
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
