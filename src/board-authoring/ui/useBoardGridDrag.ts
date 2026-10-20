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
import { PointerDragThreshold } from "~/ui/constant/PointerDragThreshold";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";

interface BoardGridSnapshot {
	readonly cells: ReadonlyArray<BoardGridCell>;
	readonly width: number;
	readonly height: number;
}

interface BoardGridDrag extends BoardGridSnapshot {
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
		readonly suppressClickRef: RefObject<boolean>;
	}
}

const positionKeyFn = ({ x, y }: BoardGridPosition) => `${x}:${y}`;

/** Owns modifier-pointer drag admission, global continuation, preview, and completion. */
export const useBoardGridDrag = ({
	cells,
	gridRef,
	height,
	onMoveFn,
	width,
}: BoardGridSnapshot & {
	readonly gridRef: RefObject<HTMLDivElement | null>;
	readonly onMoveFn: (source: BoardGridCell, target: BoardGridPosition) => void;
}): useBoardGridDrag.Output => {
	const dragRef = useRef<BoardGridDrag | undefined>(undefined);
	const moveFn = useEffectEvent(onMoveFn);
	const suppressClickRef = useRef(false);
	const [dragVisual, setDragVisualFn] = useState<BoardGridDragVisual>();
	const isCurrentSnapshotFn = useEffectEvent(
		(snapshot: BoardGridSnapshot) =>
			snapshot.cells === cells && snapshot.width === width && snapshot.height === height,
	);
	useLayoutEffect(() => {
		const drag = dragRef.current;
		if (drag === undefined || isCurrentSnapshotFn(drag)) return;
		// Retain pointer ownership until release so a retired drag still suppresses its click.
		drag.phase = "cancelled";
		setDragVisualFn(undefined);
	}, [
		cells,
		width,
		height,
	]);

	useEffect(() => {
		let clickTimeout: number | undefined;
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
		const suppressNextClickFn = () => {
			suppressClickRef.current = true;
			if (clickTimeout !== undefined) window.clearTimeout(clickTimeout);
			clickTimeout = window.setTimeout(() => {
				clickTimeout = undefined;
				suppressClickRef.current = false;
			}, 0);
		};
		const onPointerMoveFn = (event: PointerEvent) => {
			const drag = dragRef.current;
			if (drag === undefined || event.pointerId !== drag.pointerId) return;
			if (drag.phase === "cancelled" || !isCurrentSnapshotFn(drag)) return;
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
			suppressNextClickFn();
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
			// Keep the cancelled pointer until release so its click cannot open a picker.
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
			if (clickTimeout !== undefined) window.clearTimeout(clickTimeout);
			dragRef.current = undefined;
			suppressClickRef.current = false;
		};
	}, [
		gridRef,
	]);

	const startDragFn = useCallback(
		(event: ReactPointerEvent<HTMLButtonElement>, source: BoardGridCell) => {
			if (event.button !== 0 || (!event.altKey && !event.metaKey)) return;
			event.preventDefault();
			dragRef.current = {
				phase: "pressed",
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
			height,
			width,
		],
	);

	return {
		dragVisual,
		startDragFn,
		suppressClickRef,
	};
};
