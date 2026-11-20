import {
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { PointerDragThreshold } from "~/primitive/constant/PointerDragThreshold";
import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~studio/board-authoring/type/BoardGridPosition";

import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { equalBoardGridBoundsFn } from "~studio/board-authoring/fn/equalBoardGridBoundsFn";

interface BoardGridSnapshot {
	readonly mask: SpaceMaskSchema.Type;
	readonly sourceRevision: number;
	readonly cells: ReadonlyArray<BoardGridCell>;
	readonly width: number;
	readonly height: number;
}

interface BoardGridDrag extends BoardGridSnapshot {
	readonly bounds: DOMRect;
	phase: "dragging" | "pressed" | "cancelled";
	readonly pointerId: number;
	readonly pressX: number;
	readonly pressY: number;
	readonly source: BoardGridCell;
	readonly cellSize: number;
}

interface BoardGridDragVisual {
	readonly clientX: number;
	readonly clientY: number;
	readonly source: BoardGridCell;
	readonly cellSize: number;
	readonly targetKey?: string;
}

export namespace useBoardGridDrag {
	export interface Output {
		readonly dragVisual: BoardGridDragVisual | undefined;
		readonly startDragFn: (
			event: ReactPointerEvent<HTMLButtonElement>,
			source: BoardGridCell,
		) => void;
	}
}

const positionKeyFn = ({ x, y }: BoardGridPosition) => `${x}:${y}`;

/** Owns primary-pointer movement, global continuation, preview, and completion. */
export const useBoardGridDrag = ({
	cells,
	mask,
	sourceRevision,
	enabled,
	gridRef,
	height,
	onMoveFn,
	width,
}: BoardGridSnapshot & {
	readonly enabled: boolean;
	readonly gridRef: RefObject<HTMLDivElement | null>;
	readonly onMoveFn: (source: BoardGridCell, target: BoardGridPosition) => void;
}): useBoardGridDrag.Output => {
	const dragRef = useRef<BoardGridDrag | undefined>(undefined);
	const moveFn = useEffectEvent(onMoveFn);
	const [dragVisual, setDragVisualFn] = useState<BoardGridDragVisual>();
	const isCurrentSnapshotFn = useEffectEvent((snapshot: BoardGridDrag) => {
		const bounds = gridRef.current?.getBoundingClientRect();
		return (
			snapshot.cells === cells &&
			snapshot.width === width &&
			snapshot.height === height &&
			snapshot.mask === mask &&
			snapshot.sourceRevision === sourceRevision &&
			enabled &&
			bounds !== undefined &&
			equalBoardGridBoundsFn(bounds, snapshot.bounds)
		);
	});
	useLayoutEffect(() => {
		const drag = dragRef.current;
		if (drag === undefined || isCurrentSnapshotFn(drag)) return;
		// A source replacement retires movement while the original pointer still owns release.
		drag.phase = "cancelled";
		setDragVisualFn(undefined);
	}, [
		cells,
		width,
		height,
		mask,
		sourceRevision,
		enabled,
	]);

	useEffect(() => {
		const readTargetFn = (target: EventTarget | null) => {
			if (!(target instanceof Element)) return undefined;
			const cell = target.closest<HTMLElement>("[data-board-grid-cell]");
			if (cell === null || gridRef.current?.contains(cell) !== true) return undefined;
			const x = Number(cell.dataset.x);
			const y = Number(cell.dataset.y);
			return Number.isSafeInteger(x) && Number.isSafeInteger(y)
				? {
						x,
						y,
					}
				: undefined;
		};
		const resetFn = () => {
			dragRef.current = undefined;
			setDragVisualFn(undefined);
		};
		const onPointerMoveFn = (event: PointerEvent) => {
			const drag = dragRef.current;
			if (drag === undefined || event.pointerId !== drag.pointerId) return;
			if ((event.buttons & 1) === 0) {
				resetFn();
				return;
			}
			if (drag.phase === "cancelled") return;
			if (!isCurrentSnapshotFn(drag)) {
				drag.phase = "cancelled";
				setDragVisualFn(undefined);
				return;
			}
			event.preventDefault();
			if (
				drag.phase === "pressed" &&
				Math.hypot(event.clientX - drag.pressX, event.clientY - drag.pressY) <
					PointerDragThreshold
			)
				return;
			const target = readTargetFn(event.target);
			const targetKey = target === undefined ? undefined : positionKeyFn(target);
			drag.phase = "dragging";
			setDragVisualFn({
				clientX: event.clientX,
				clientY: event.clientY,
				source: drag.source,
				cellSize: drag.cellSize,
				targetKey,
			});
		};
		const finishFn = (event: PointerEvent, commit: boolean) => {
			const drag = dragRef.current;
			if (drag === undefined || event.pointerId !== drag.pointerId) return;
			let target: BoardGridPosition | undefined;
			if (drag.phase === "dragging" && isCurrentSnapshotFn(drag)) {
				event.preventDefault();
				if (commit) target = readTargetFn(event.target);
			}
			// Completion retires the gesture before an accepted callback may reenter or throw.
			resetFn();
			if (target === undefined || (target.x === drag.source.x && target.y === drag.source.y))
				return;
			moveFn(drag.source, target);
		};
		const onPointerUpFn = (event: PointerEvent) => finishFn(event, true);
		const onPointerCancelFn = (event: PointerEvent) => finishFn(event, false);
		const onBlurFn = () => {
			const drag = dragRef.current;
			if (drag === undefined) return;
			// A blurred press cannot regain movement through an old pointer sample.
			drag.phase = "cancelled";
			setDragVisualFn(undefined);
		};
		window.addEventListener("pointermove", onPointerMoveFn);
		window.addEventListener("pointerup", onPointerUpFn);
		window.addEventListener("pointercancel", onPointerCancelFn);
		window.addEventListener("blur", onBlurFn);
		return () => {
			window.removeEventListener("pointermove", onPointerMoveFn);
			window.removeEventListener("pointerup", onPointerUpFn);
			window.removeEventListener("pointercancel", onPointerCancelFn);
			window.removeEventListener("blur", onBlurFn);
			dragRef.current = undefined;
		};
	}, [
		gridRef,
	]);

	const startDragFn = useCallback(
		(event: ReactPointerEvent<HTMLButtonElement>, source: BoardGridCell) => {
			if (event.button !== 0 || !enabled) return;
			const bounds = gridRef.current?.getBoundingClientRect();
			if (bounds === undefined) return;
			event.preventDefault();
			dragRef.current = {
				phase: "pressed",
				bounds,
				mask,
				sourceRevision,
				cells,
				width,
				height,
				pointerId: event.pointerId,
				pressX: event.clientX,
				pressY: event.clientY,
				source,
				cellSize: event.currentTarget.getBoundingClientRect().width,
			};
		},
		[
			cells,
			gridRef,
			height,
			width,
			mask,
			sourceRevision,
			enabled,
		],
	);

	return {
		dragVisual,
		startDragFn,
	};
};
