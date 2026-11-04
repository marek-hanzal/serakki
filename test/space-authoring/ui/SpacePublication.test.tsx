// @vitest-environment jsdom

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";

import { act, type ComponentProps } from "react";
import { afterAll, beforeAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { StudioDraftConflictDialog } from "~/authoring-session/ui/StudioDraftConflictDialog";
import type { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import type { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import type { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import type { AtmosphereSelector } from "~/atmosphere-authoring/ui/AtmosphereSelector";
import type { BoardGrid } from "~/board-authoring/ui/BoardGrid";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { mountFormFn, projectFn, space } from "./SpacePublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		page?: ComponentProps<typeof StudioFormSectionPage>;
		title?: ComponentProps<typeof StudioTextControl>;
		atmosphere?: ComponentProps<typeof AtmosphereSelector>;
		numbers: Map<string, ComponentProps<typeof StudioNumberControl>>;
		board?: ComponentProps<typeof BoardGrid>;
	} = {
		numbers: new Map(),
	};
	return state;
});
vi.mock("~/studio-control/ui/StudioFormSectionPage", () => ({
	StudioFormSectionPage: (props: ComponentProps<typeof StudioFormSectionPage>) => {
		controls.page = props;
		return (
			<>
				<StudioDraftConflictDialog confirmation={props.confirmation} />
				{props.notice}
				{props.children}
			</>
		);
	},
}));
vi.mock("~/studio-control/ui/StudioTextControl", () => ({
	StudioTextControl: (props: ComponentProps<typeof StudioTextControl>) => {
		controls.title = props;
		return null;
	},
}));

vi.mock("~/studio-control/ui/StudioNumberControl", () => ({
	StudioNumberControl: (props: ComponentProps<typeof StudioNumberControl>) => {
		controls.numbers.set(props.label, props);
		return null;
	},
}));
vi.mock("~/atmosphere-authoring/ui/AtmosphereSelector", () => ({
	AtmosphereSelector: (props: ComponentProps<typeof AtmosphereSelector>) => {
		controls.atmosphere = props;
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
	controls.atmosphere = undefined;
	controls.board = undefined;
	controls.numbers.clear();
});
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});
const pageFn = () => {
	if (controls.page === undefined) throw new Error("Missing form actions.");
	if (controls.page.draft !== undefined) throw new Error("Expected space-owned actions.");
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
	await fixture.sectionFn("atmosphere");
	await act(async () => controls.atmosphere?.onChangeFn("atmosphere:default"));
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

it("marks the invalid saved placement after an earlier masked draft guide", async () => {
	fixture = await mountFormFn();
	await fixture.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable Board.");
	const invalid = {
		itemUid: "missing",
		x: 1,
		y: 0,
	};
	await act(async () =>
		board.onCellsChangeFn([
			...space.board,
			invalid,
		]),
	);
	const current = controls.board;
	if (current?.mode !== "edit" || current.onMaskPaintFn === undefined)
		throw new Error("Missing editable mask.");
	const paintFn = current.onMaskPaintFn;
	await act(async () =>
		paintFn(
			[
				{
					x: 0,
					y: 0,
				},
			],
			false,
		),
	);
	const projected = controls.board;
	if (projected?.mode !== "edit") throw new Error("Missing projected Board.");
	expect(projected.mask).toEqual([
		{
			x: 0,
			y: 0,
		},
	]);
	expect(projected.invalidCells).toEqual([
		invalid,
	]);
	expect(projected.cells).toHaveLength(2);
	expect(pageFn().saveEnabled).toBe(false);
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
});

it("confirms a space write against fresh config while preserving an externally added peer", async () => {
	fixture = await mountFormFn();
	await editTitleFn("Local title");
	await fixture.publishFn(
		projectFn(2, [
			space,
			{
				...space,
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
		document.querySelectorAll<HTMLButtonElement>(
			'[data-ui="StudioDraftConflictDialog"] button',
		),
	).find((button) => button.textContent === "Save");
	if (save === undefined) throw new Error("Missing conflict Save.");
	await act(async () => save.click());
	expect(await leaving).toBe(true);
	expect(fixture.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			config: expect.objectContaining({
				spaces: [
					expect.objectContaining({
						uid: "space",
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

it("edits and saves an accepted 64-column board through its existing space form", async () => {
	fixture = await mountFormFn({
		project: projectFn(1, [
			{
				...space,
				width: 64,
			},
		]),
	});
	await fixture.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable 64-column Board.");
	expect(board.width).toBe(64);
	await act(async () =>
		board.onCellsChangeFn([
			{
				itemUid: "water",
				x: 63,
				y: 1,
			},
		]),
	);
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	expect(fixture.replaceConfigFn).toHaveBeenCalledWith(
		expect.objectContaining({
			config: expect.objectContaining({
				spaces: [
					{
						...space,
						width: 64,
						board: [
							{
								itemUid: "water",
								x: 63,
								y: 1,
							},
						],
					},
				],
			}),
		}),
	);
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/space-publication/spaces/space/detail/board",
	);
});

it("edits UID new separately from creation and retains a fresh draft across its section routes", async () => {
	const existing = {
		...space,
		uid: "new",
		title: "Existing new",
	};
	fixture = await mountFormFn({
		spaceUid: "new",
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
	expect(fixture.replaceConfigFn.mock.lastCall?.[0].config.spaces).toEqual([
		edited,
	]);
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/space-publication/spaces/new/detail/general",
	);
	await act(async () =>
		fixture?.router.navigate({
			href: "/desktop/studio/space-publication/spaces/new/general",
		}),
	);
	expect(controls.title?.value).toBe("");
	await editDraftFn();
	expect(
		await fixture.owner.requestLeaveFn({
			routeId: "/desktop/studio/$projectId/spaces/new/$sectionId",
			fullPath: "/desktop/studio/$projectId/spaces/new/$sectionId",
			params: {
				projectId: "space-publication",
				sectionId: "general",
			},
			pathname: "/desktop/studio/space-publication/spaces/new/general",
			search: {},
		}),
	).toBe(true);
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
	await fixture.sectionFn("general");
	expectDraftFn();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	const saved = fixture.replaceConfigFn.mock.lastCall?.[0].config.spaces;
	const created = saved?.[1];
	if (created === undefined) throw new Error("Missing saved new space.");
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
		`/desktop/studio/space-publication/spaces/${created.uid}/detail/general`,
	);
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
