// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

const picker = vi.hoisted(() => {
	const request: {
		current?: {
			readonly onSelectFn: (uid: string) => void;
			readonly onCloseFn: () => void;
		};
	} = {};
	return request;
});
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
	}),
}));
vi.mock("~/board-authoring/ui/BoardItemPicker", () => ({
	BoardItemPicker: (props: NonNullable<typeof picker.current>) => {
		picker.current = props;
		return <div data-ui="TestBoardItemPicker" />;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const mountFn = async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	let cells: readonly BoardGridCell[] = [];
	let width = 3;
	let height = 2;
	let mounted = true;
	const onCellsChangeFn = vi.fn();
	const renderFn = () =>
		act(async () =>
			root.render(
				<BoardGrid
					cells={cells}
					width={width}
					height={height}
					mode="edit"
					onCellsChangeFn={onCellsChangeFn}
				/>,
			),
		);
	const unmountFn = async () => {
		if (!mounted) return;
		mounted = false;
		await act(async () => root.unmount());
		host.remove();
	};
	cleanups.push(unmountFn);
	await renderFn();
	const openFn = async () => {
		const cell = host.querySelector<HTMLButtonElement>(
			'[data-board-grid-cell][data-x="2"][data-y="1"]',
		);
		if (cell === null) throw new Error("Missing picker cell.");
		await act(async () => cell.click());
		if (picker.current === undefined) throw new Error("Missing picker callbacks.");
		return picker.current;
	};
	return {
		host,
		onCellsChangeFn,
		renderFn,
		unmountFn,
		openFn,
		replaceFn: async (field: "cells" | "width" | "height") => {
			if (field === "cells")
				cells = [
					{
						itemUid: "water",
						x: 2,
						y: 1,
					},
				];
			if (field === "width") width = 1;
			if (field === "height") height = 1;
			await renderFn();
		},
	};
};

it.each([
	"cells",
	"width",
	"height",
] as const)(
	"retires a pending placement on %s replacement before it can overwrite the new Board",
	async (field) => {
		const fixture = await mountFn();
		const stale = await fixture.openFn();
		await fixture.replaceFn(field);
		expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
		await act(async () => stale.onSelectFn("water"));
		expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	},
);

it("keeps one request across same-snapshot renders and retires old close and selection callbacks through reopen and unmount", async () => {
	const fixture = await mountFn();
	const first = await fixture.openFn();
	await fixture.renderFn();
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).not.toBeNull();
	await act(async () => first.onCloseFn());
	const current = await fixture.openFn();
	await act(async () => {
		first.onCloseFn();
		first.onSelectFn("water");
	});
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).not.toBeNull();
	await act(async () => {
		current.onSelectFn("water");
		current.onSelectFn("water");
	});
	expect(fixture.onCellsChangeFn).toHaveBeenCalledExactlyOnceWith([
		{
			itemUid: "water",
			x: 2,
			y: 1,
		},
	]);
	const retiring = await fixture.openFn();
	await fixture.unmountFn();
	await act(async () => retiring.onSelectFn("water"));
	expect(fixture.onCellsChangeFn).toHaveBeenCalledOnce();
});
