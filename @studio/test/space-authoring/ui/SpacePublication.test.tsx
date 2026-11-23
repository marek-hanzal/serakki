// @vitest-environment jsdom
// long-file: 399 lines; one Space form publication harness (captured controls over the routed fixture) shared by its placement, same-turn pinning and conflict, size, and creation and section-retention scenarios.

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";

import { act, type ComponentProps } from "react";
import { afterAll, beforeAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import type { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import type { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import type { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import type { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import type { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
import type { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";

import { mountFormFn, projectFn, space } from "./SpacePublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		page?: ComponentProps<typeof StudioFormSectionPage>;
		title?: ComponentProps<typeof StudioTextControl>;
		description?: ComponentProps<typeof StudioTextAreaControl>;
		atmosphere?: ComponentProps<typeof AtmosphereSelector>;
		numbers: Map<string, ComponentProps<typeof StudioNumberControl>>;
		board?: ComponentProps<typeof BoardGrid>;
	} = {
		numbers: new Map(),
	};
	return state;
});
vi.mock("~studio/studio-control/ui/StudioFormSectionPage", () => ({
	StudioFormSectionPage: (props: ComponentProps<typeof StudioFormSectionPage>) => {
		controls.page = props;
		return (
			<>
				<StudioDraftConflictDialog confirmation={props.draft?.confirmation} />
				{props.notice}
				{props.children}
			</>
		);
	},
}));
vi.mock("~studio/studio-control/ui/StudioTextControl", () => ({
	StudioTextControl: (props: ComponentProps<typeof StudioTextControl>) => {
		controls.title = props;
		return null;
	},
}));
vi.mock("~studio/studio-control/ui/StudioTextAreaControl", () => ({
	StudioTextAreaControl: (props: ComponentProps<typeof StudioTextAreaControl>) => {
		controls.description = props;
		return null;
	},
}));
vi.mock("~studio/studio-control/ui/StudioNumberControl", () => ({
	StudioNumberControl: (props: ComponentProps<typeof StudioNumberControl>) => {
		controls.numbers.set(props.label, props);
		return null;
	},
}));
vi.mock("~studio/atmosphere-authoring/ui/AtmosphereSelector", () => ({
	AtmosphereSelector: (props: ComponentProps<typeof AtmosphereSelector>) => {
		controls.atmosphere = props;
		return null;
	},
}));
vi.mock("~studio/board-authoring/ui/BoardGrid", () => ({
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
	controls.description = undefined;
	controls.atmosphere = undefined;
	controls.board = undefined;
	controls.numbers.clear();
});
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});
const pageFn = () => {
	const draft = controls.page?.draft;
	if (draft === undefined) throw new Error("Missing Space draft actions.");
	return {
		saveEnabled: (draft.isNew || draft.dirty) && draft.canSave,
		saveFn: draft.saveFn,
		saving: draft.pending,
	};
};
const editTitleFn = async (title: string) => {
	if (controls.title === undefined) throw new Error("Missing title control.");
	const control = controls.title;
	await act(async () => control.onChangeFn(title));
};
const editDraftFn = async () => {
	if (fixture === undefined) throw new Error("Missing mounted form.");
	await editTitleFn("Local title");
	await act(async () => controls.description?.onChangeFn("Local description"));
	await act(async () => controls.numbers.get("Width")?.onChangeFn(4));
	await act(async () => controls.numbers.get("Height")?.onChangeFn(3));
	await fixture.sectionFn("atmosphere");
	await act(async () => controls.atmosphere?.onChangeFn(301));
	await fixture.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable Board.");
	await act(async () =>
		board.onCellsChangeFn([
			{
				itemUid: 101,
				x: 3,
				y: 2,
			},
		]),
	);
};
const expectDraftFn = () => {
	expect(controls.title?.value).toBe("Local title");
	expect(controls.description?.value).toBe("Local description");
	expect(controls.numbers.get("Width")?.value).toBe(4);
	expect(controls.numbers.get("Height")?.value).toBe(3);
	expect(controls.board?.cells).toEqual([
		{
			itemUid: 101,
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
		itemUid: 999993,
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
	if (current?.mode !== "edit") throw new Error("Missing editable Board.");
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
	const painted = controls.board;
	if (painted?.mode !== "edit") throw new Error("Missing painted Board.");
	expect(painted.mask).toEqual([
		{
			x: 0,
			y: 0,
		},
	]);
	expect(painted.invalidCells).toEqual([]);
	const { saveFn } = pageFn();
	await act(async () => {
		expect(await saveFn()).toBe(false);
	});
	// The Save issue indexes the projected board, past the masked draft guide.
	const projected = controls.board;
	if (projected?.mode !== "edit") throw new Error("Missing projected Board.");
	expect(projected.invalidCells).toEqual([
		invalid,
	]);
	expect(projected.cells).toHaveLength(2);
	expect(fixture.replaceConfigFn).not.toHaveBeenCalled();
});

it("pins a same-turn first edit to its source and confirms it against fresh config while preserving an externally added peer", async () => {
	fixture = await mountFormFn();
	const f = fixture;
	await f.sectionFn("board");
	const board = controls.board;
	if (board?.mode !== "edit") throw new Error("Missing editable Board.");
	await act(async () => {
		board.onCellsChangeFn([
			{
				itemUid: 101,
				x: 1,
				y: 1,
			},
		]);
		await f.publishFn(
			projectFn(2, [
				{
					...space,
					title: "Remote title",
					height: 3,
				},
				{
					...space,
					uid: 12004,
					title: "Agent peer",
				},
			]),
		);
	});
	await f.sectionFn("general");
	expect(controls.title?.value).toBe(space.title);
	expect(controls.numbers.get("Height")?.value).toBe(space.height);
	expect(document.querySelector('[data-ui="StudioDraftConflictDialog"]')).toBeNull();
	await editTitleFn("Local title");
	const owner = f.owner;
	const { leaving } = await act(async () => ({
		leaving: owner.requestLeaveFn(),
	}));
	expect(owner.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => {
		void fixture?.owner.decideFn("save");
	});
	const save = Array.from(
		document.querySelectorAll<HTMLButtonElement>(
			'[data-ui="StudioDraftConflictDialog"] button',
		),
	).find((button) => button.textContent === "Save");
	if (save === undefined) throw new Error("Missing conflict Save.");
	await act(async () => {
		save.click();
		expect(await leaving).toBe(true);
	});
	expect(fixture.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			config: expect.objectContaining({
				spaces: [
					expect.objectContaining({
						uid: 12001,
						title: "Local title",
					}),
					expect.objectContaining({
						uid: 12004,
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
				itemUid: 101,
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
								itemUid: 101,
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
		"/studio/space-publication/spaces/12001/detail/board",
	);
});

it("edits a numeric UID separately from creation and retains a fresh draft across its section routes", async () => {
	const existing = {
		...space,
		uid: 12003,
		title: "Existing new",
	};
	fixture = await mountFormFn({
		spaceUid: 12003,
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
		"/studio/space-publication/spaces/12003/detail/general",
	);
	await act(async () =>
		fixture?.router.navigate({
			href: "/studio/space-publication/spaces/new/general",
		}),
	);
	expect(controls.title?.value).toBe("");
	await editDraftFn();
	expect(
		await fixture.owner.requestLeaveFn({
			routeId: "/_app/studio/$projectId/spaces/new/$sectionId",
			fullPath: "/studio/$projectId/spaces/new/$sectionId",
			params: {
				projectId: "space-publication",
				sectionId: "general",
			},
			pathname: "/studio/space-publication/spaces/new/general",
			search: {},
		}),
	).toBe(true);
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
	await fixture.sectionFn("general");
	expectDraftFn();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	const router = fixture.router;
	const commitLocationFn = router.commitLocation.bind(router);
	const navigation = Promise.withResolvers<void>();
	const commit = vi.spyOn(router, "commitLocation").mockImplementation(async (...location) => {
		await navigation.promise;
		return commitLocationFn(...location);
	});
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = pageFn().saveFn();
		await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
	});
	// The accepted new space projects canonical source while its saved navigation waits.
	expect(pageFn().saving).toBe(false);
	expect(controls.title?.value).toBe("Local title");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	await act(async () => {
		navigation.resolve();
		expect(await saving).toBe(true);
	});
	const saved = fixture.replaceConfigFn.mock.lastCall?.[0].config.spaces;
	const created = saved?.[1];
	if (created === undefined) throw new Error("Missing saved new space.");
	expect(saved).toHaveLength(2);
	expect(saved?.[0]).toEqual(edited);
	expect(created).toMatchObject({
		title: "Local title",
		description: "Local description",
		width: 4,
		height: 3,
		board: controls.board?.cells,
	});
	expect(created.uid).toBe(12009);
	expect(fixture.router.state.location.pathname).toBe(
		`/studio/space-publication/spaces/${created.uid}/detail/general`,
	);
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
