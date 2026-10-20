// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => createElement("span"),
}));

vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
	}),
}));

vi.mock("~/board-authoring/ui/BoardItemPicker", () => ({
	BoardItemPicker: ({
		onSelectFn,
		onCloseFn,
	}: {
		onSelectFn: (itemUid: string) => void;
		onCloseFn: () => void;
	}) => (
		<button
			data-ui="TestBoardItemChoice"
			onClick={() => {
				onSelectFn("water");
				onCloseFn();
			}}
			type="button"
		>
			Water
		</button>
	),
}));

import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const largeTemplate = TemplateSchema.parse({
	uid: "large-board",
	title: "Large board",
	width: Number.MAX_SAFE_INTEGER,
	height: Number.MAX_SAFE_INTEGER,
	board: [],
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const changeWindowOriginFn = async (container: HTMLElement, axis: "x" | "y", value: number) => {
	const input = container.querySelector<HTMLInputElement>(`input[name="board-window-${axis}"]`);
	const setValueFn = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (input === null || setValueFn === undefined) throw new Error("Missing window origin input.");
	await act(async () => {
		setValueFn.call(input, String(value));
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

describe("BoardGrid presentation window", () => {
	it("renders admitted huge dimensions without allocating the complete board", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const cellsFn = () => container.querySelectorAll('[data-ui="EditorBoardGridSlot"]');
		const originFn = () =>
			[
				"x",
				"y",
			].map((axis) =>
				Number(
					container.querySelector<HTMLInputElement>(`input[name="board-window-${axis}"]`)
						?.value,
				),
			);
		await act(async () => {
			root.render(
				<BoardGrid
					cells={largeTemplate.board}
					height={largeTemplate.height}
					items={boardSpaceProject.config.itemById}
					mode="detail"
					projectId={boardSpaceProject.projectId}
					width={largeTemplate.width}
				/>,
			);
		});
		expect(cellsFn().length).toBeGreaterThan(0);
		expect(cellsFn().length).toBeLessThan(10_000);
		await changeWindowOriginFn(container, "x", largeTemplate.width);
		await changeWindowOriginFn(container, "y", largeTemplate.height);
		expect(cellsFn().length).toBeGreaterThan(0);
		expect(cellsFn().length).toBeLessThan(10_000);
		const requestedOrigin = originFn();
		for (const [index, axis] of [
			"x",
			"y",
		].entries()) {
			const max = container.querySelector<HTMLInputElement>(
				`input[name="board-window-${axis}"]`,
			)?.max;
			if (max === undefined || max === "") throw new Error("Missing admitted window end.");
			const coordinate = requestedOrigin[index];
			expect(Number.isSafeInteger(coordinate)).toBe(true);
			expect(coordinate).toBeGreaterThan(0);
			expect(coordinate).toBeLessThan(largeTemplate.width);
			expect(coordinate).toBe(Number(max));
		}
		await act(async () => {
			root.render(
				<BoardGrid
					cells={[]}
					height={2}
					items={boardSpaceProject.config.itemById}
					mode="detail"
					projectId={boardSpaceProject.projectId}
					width={2}
				/>,
			);
		});
		expect(cellsFn()).toHaveLength(4);
		expect(container.querySelector('[data-ui="EditorBoardGridWindow"]')).toBeNull();
		await act(async () => {
			root.render(
				<BoardGrid
					cells={largeTemplate.board}
					height={largeTemplate.height}
					items={boardSpaceProject.config.itemById}
					mode="detail"
					projectId={boardSpaceProject.projectId}
					width={largeTemplate.width}
				/>,
			);
		});
		expect(cellsFn().length).toBeGreaterThan(0);
		expect(cellsFn().length).toBeLessThan(10_000);
		expect(originFn()).toEqual(requestedOrigin);
	});

	it("picks and drops at absolute high coordinates while preserving off-window placements", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const original = {
			itemUid: "water",
			x: 0,
			y: 0,
		};
		let cells: ReadonlyArray<BoardGridCell> = [
			original,
		];
		const renderFn = () =>
			root.render(
				<BoardGrid
					cells={cells}
					height={largeTemplate.height}
					mode="edit"
					onCellsChangeFn={(next) => {
						cells = next;
						renderFn();
					}}
					width={largeTemplate.width}
				/>,
			);
		await act(async () => renderFn());
		await changeWindowOriginFn(container, "x", largeTemplate.width - 64);
		await changeWindowOriginFn(container, "y", largeTemplate.height - 64);
		const x = largeTemplate.width - 2;
		const y = largeTemplate.height - 2;
		const findCellFn = (cellX: number, cellY: number) => {
			const cell = container.querySelector<HTMLButtonElement>(
				`[data-board-grid-cell][data-x="${cellX}"][data-y="${cellY}"]`,
			);
			if (cell === null) throw new Error("Missing absolute window cell.");
			return cell;
		};
		await act(async () => findCellFn(x, y).click());
		const choice = container.querySelector<HTMLButtonElement>(
			'[data-ui="TestBoardItemChoice"]',
		);
		if (choice === null) throw new Error("Missing placement picker.");
		await act(async () => choice.click());
		expect(cells).toEqual([
			original,
			{
				itemUid: "water",
				x,
				y,
			},
		]);
		const dispatchPointerFn = (element: EventTarget, type: string, clientX: number) => {
			const event = new MouseEvent(type, {
				altKey: true,
				bubbles: true,
				button: 0,
				cancelable: true,
				clientX,
				clientY: 0,
			});
			Object.defineProperty(event, "pointerId", {
				value: 1,
			});
			element.dispatchEvent(event);
		};
		const source = findCellFn(x, y);
		const target = findCellFn(x + 1, y);
		await act(async () => {
			dispatchPointerFn(source, "pointerdown", 0);
			dispatchPointerFn(target, "pointermove", 20);
			dispatchPointerFn(target, "pointerup", 20);
		});
		expect(cells).toEqual([
			original,
			{
				itemUid: "water",
				x: x + 1,
				y,
			},
		]);
	});
});
