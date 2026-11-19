import {
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
} from "react";
import type { BoardGridPosition } from "~studio/board-authoring/type/BoardGridPosition";
import { equalBoardGridBoundsFn } from "~studio/board-authoring/fn/equalBoardGridBoundsFn";

export namespace useBoardGridPaint {
	export interface Props {
		readonly enabled: boolean;
		readonly gridRef: RefObject<HTMLDivElement | null>;
		readonly width: number;
		readonly height: number;
		readonly tool: string;
		readonly itemUid?: number;
		readonly sourceRevision: number;
		readonly paintFn: (positions: readonly BoardGridPosition[]) => void;
	}
	export interface Output {
		readonly startPaintFn: (
			event: ReactPointerEvent<HTMLButtonElement>,
			position: BoardGridPosition,
		) => void;
	}
}

const lineCellsFn = (from: BoardGridPosition, to: BoardGridPosition) => {
	const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
	return Array.from(
		{
			length: steps + 1,
		},
		(_, index) => ({
			x: Math.round(from.x + (to.x - from.x) * (steps === 0 ? 0 : index / steps)),
			y: Math.round(from.y + (to.y - from.y) * (steps === 0 ? 0 : index / steps)),
		}),
	);
};

/** One brush stroke owns continuation only; the Space draft remains the authored truth. */
export const useBoardGridPaint = ({
	enabled,
	gridRef,
	width,
	height,
	tool,
	itemUid,
	sourceRevision,
	paintFn,
}: useBoardGridPaint.Props): useBoardGridPaint.Output => {
	const strokeRef = useRef<
		| {
				readonly pointerId: number;
				readonly bounds: DOMRect;
				last: BoardGridPosition;
				readonly visited: Set<string>;
		  }
		| undefined
	>(undefined);
	const applyFn = useEffectEvent(paintFn);
	const continueFn = useEffectEvent((event: PointerEvent, finishing = false) => {
		const stroke = strokeRef.current;
		if (stroke === undefined || event.pointerId !== stroke.pointerId) return;
		if (!finishing && (event.buttons & 1) === 0) {
			strokeRef.current = undefined;
			return;
		}
		const grid = gridRef.current;
		if (grid === null) return;
		const bounds = grid.getBoundingClientRect();
		// A reflow must not turn a release into painting a different cell.
		if (
			bounds.width <= 0 ||
			bounds.height <= 0 ||
			!equalBoardGridBoundsFn(bounds, stroke.bounds)
		) {
			strokeRef.current = undefined;
			return;
		}
		const point = {
			x: Math.floor(((event.clientX - bounds.left) / bounds.width) * width),
			y: Math.floor(((event.clientY - bounds.top) / bounds.height) * height),
		};
		if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) {
			strokeRef.current = undefined;
			return;
		}
		event.preventDefault();
		const positions = lineCellsFn(stroke.last, point).filter(({ x, y }) => {
			const key = `${x}:${y}`;
			if (stroke.visited.has(key)) return false;
			stroke.visited.add(key);
			return true;
		});
		stroke.last = point;
		// biome-ignore lint/plugin/review-if-heavy-block: Pointer ownership, button state, grid bounds and cell admission are separate checks before writing newly visited cells.
		if (positions.length > 0) {
			try {
				applyFn(positions);
			} catch (cause) {
				strokeRef.current = undefined;
				throw cause;
			}
		}
	});
	useLayoutEffect(() => {
		strokeRef.current = undefined;
	}, [
		enabled,
		width,
		height,
		tool,
		itemUid,
		sourceRevision,
	]);
	useEffect(() => {
		const moveFn = (event: PointerEvent) => continueFn(event);
		const upFn = (event: PointerEvent) => {
			try {
				continueFn(event, true);
			} finally {
				if (strokeRef.current?.pointerId === event.pointerId) strokeRef.current = undefined;
			}
		};
		const finishFn = (event: PointerEvent) => {
			if (strokeRef.current?.pointerId === event.pointerId) strokeRef.current = undefined;
		};
		const retireFn = () => {
			strokeRef.current = undefined;
		};
		window.addEventListener("pointermove", moveFn);
		window.addEventListener("pointerup", upFn);
		window.addEventListener("pointercancel", finishFn);
		window.addEventListener("lostpointercapture", finishFn);
		window.addEventListener("blur", retireFn);
		return () => {
			window.removeEventListener("pointermove", moveFn);
			window.removeEventListener("pointerup", upFn);
			window.removeEventListener("pointercancel", finishFn);
			window.removeEventListener("lostpointercapture", finishFn);
			window.removeEventListener("blur", retireFn);
			retireFn();
		};
	}, []);
	const startPaintFn = (
		event: ReactPointerEvent<HTMLButtonElement>,
		position: BoardGridPosition,
	) => {
		if (!enabled || event.button !== 0) return;
		const bounds = gridRef.current?.getBoundingClientRect();
		if (bounds === undefined) return;
		event.preventDefault();
		strokeRef.current = {
			pointerId: event.pointerId,
			bounds,
			last: position,
			visited: new Set([
				`${position.x}:${position.y}`,
			]),
		};
		try {
			paintFn([
				position,
			]);
		} catch (cause) {
			strokeRef.current = undefined;
			throw cause;
		}
	};
	return {
		startPaintFn,
	};
};
