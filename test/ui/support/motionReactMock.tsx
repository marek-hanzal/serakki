import {
	createElement,
	forwardRef,
	type CSSProperties,
	type ComponentPropsWithoutRef,
	type ElementType,
	type MouseEvent as ReactMouseEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
} from "react";

interface MockMotionValue<T> {
	get: () => T;
	set: (value: T) => void;
}

interface MockDragControls {
	bind: () => void;
	start: () => void;
	stop: () => void;
	cancel: () => void;
}

interface MotionTestCompletion {
	readonly complete: () => void;
}

const completions: MotionTestCompletion[] = [];

export const motionTestRuntime = {
	autoComplete: true,
	completions,
	reset() {
		this.autoComplete = true;
		this.completions.splice(0);
	},
	finish(...indexes: ReadonlyArray<number>) {
		for (const index of indexes) this.completions[index]?.complete();
	},
};

export const useMotionValue = <T,>(initial: T): MockMotionValue<T> => {
	const value = useRef(initial);
	return useMemo(
		() => ({
			get: () => value.current,
			set: (next: T) => {
				value.current = next;
			},
		}),
		[],
	);
};

export const useDragControls = () =>
	useMemo<MockDragControls>(
		() => ({
			bind: () => undefined,
			start: () => undefined,
			stop: () => undefined,
			cancel: () => undefined,
		}),
		[],
	);

interface PanInfoLike {
	readonly point: {
		readonly x: number;
		readonly y: number;
	};
	readonly delta: {
		readonly x: number;
		readonly y: number;
	};
	readonly offset: {
		readonly x: number;
		readonly y: number;
	};
	readonly velocity: {
		readonly x: number;
		readonly y: number;
	};
}

interface MotionOnlyProps {
	readonly animate?: unknown;
	readonly exit?: unknown;
	readonly initial?: unknown;
	readonly layout?: unknown;
	readonly transition?: unknown;
	readonly drag?: unknown;
	readonly dragControls?: unknown;
	readonly dragListener?: unknown;
	readonly dragMomentum?: unknown;
	readonly dragElastic?: unknown;
	readonly onAnimationComplete?: () => void;
	readonly onDragStart?: (event: PointerEvent, info: PanInfoLike) => void;
	readonly onDrag?: (event: PointerEvent, info: PanInfoLike) => void;
	readonly onDragEnd?: (event: PointerEvent, info: PanInfoLike) => void;
	readonly onHoverStart?: (event: MouseEvent) => void;
	readonly onHoverEnd?: (event: MouseEvent) => void;
	readonly onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
	readonly onPointerMove?: (event: ReactPointerEvent<HTMLElement>) => void;
	readonly onPointerUp?: (event: ReactPointerEvent<HTMLElement>) => void;
	readonly onPointerCancel?: (event: ReactPointerEvent<HTMLElement>) => void;
	readonly onMouseEnter?: (event: ReactMouseEvent<HTMLElement>) => void;
	readonly onMouseLeave?: (event: ReactMouseEvent<HTMLElement>) => void;
}

type MockMotionProps<TElement extends ElementType> = ComponentPropsWithoutRef<TElement> &
	MotionOnlyProps & {
		readonly children?: ReactNode;
	};

const readStyle = (style: CSSProperties | undefined): CSSProperties | undefined => {
	if (style === undefined) return undefined;
	const next: CSSProperties = {
		...style,
	};
	for (const [key, value] of Object.entries(style)) {
		if (key === "x" || key === "y") {
			Reflect.deleteProperty(next, key);
			continue;
		}
		if (
			value !== null &&
			typeof value === "object" &&
			"get" in value &&
			typeof value.get === "function"
		) {
			Reflect.set(next, key, value.get());
			continue;
		}
	}
	return next;
};

const panInfo = (
	event: ReactPointerEvent<HTMLElement>,
	start: {
		readonly x: number;
		readonly y: number;
	},
	previous: {
		readonly x: number;
		readonly y: number;
	},
): PanInfoLike => ({
	point: {
		x: event.clientX,
		y: event.clientY,
	},
	delta: {
		x: event.clientX - previous.x,
		y: event.clientY - previous.y,
	},
	offset: {
		x: event.clientX - start.x,
		y: event.clientY - start.y,
	},
	velocity: {
		x: 0,
		y: 0,
	},
});

const createMotionComponent = <TElement extends ElementType>(element: TElement) =>
	forwardRef<HTMLElement, MockMotionProps<TElement>>(function MockMotionComponent(
		{
			animate: animateTarget,
			exit: _exit,
			initial: _initial,
			layout: _layout,
			transition: _transition,
			drag: _drag,
			dragControls,
			dragListener: _dragListener,
			dragMomentum: _dragMomentum,
			dragElastic: _dragElastic,
			onAnimationComplete,
			onDragStart,
			onDrag,
			onDragEnd,
			onHoverStart,
			onHoverEnd,
			onPointerDown,
			onPointerMove,
			onPointerUp,
			onPointerCancel,
			onMouseEnter,
			onMouseLeave,
			style,
			...props
		},
		ref,
	) {
		const gesture = useRef<{
			start: {
				x: number;
				y: number;
			};
			previous: {
				x: number;
				y: number;
			};
			started: boolean;
		} | null>(null);

		useEffect(() => {
			if (onAnimationComplete === undefined) return;
			let active = true;
			const completion = {
				complete: () => {
					if (!active) return;
					active = false;
					onAnimationComplete();
				},
			};
			motionTestRuntime.completions.push(completion);
			if (motionTestRuntime.autoComplete) queueMicrotask(completion.complete);
			return () => {
				active = false;
			};
		}, [
			animateTarget,
			onAnimationComplete,
		]);

		return createElement(element, {
			...props,
			ref,
			style: readStyle(style),
			onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
				if (
					typeof dragControls === "object" &&
					dragControls !== null &&
					"bind" in dragControls &&
					typeof dragControls.bind === "function"
				) {
					dragControls.bind();
				}
				onPointerDown?.(event);
				gesture.current = {
					start: {
						x: event.clientX,
						y: event.clientY,
					},
					previous: {
						x: event.clientX,
						y: event.clientY,
					},
					started: false,
				};
			},
			onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
				onPointerMove?.(event);
				const current = gesture.current;
				if (current === null) return;
				const info = panInfo(event, current.start, current.previous);
				if (!current.started && Math.hypot(info.offset.x, info.offset.y) >= 6) {
					current.started = true;
					onDragStart?.(event.nativeEvent, info);
				}
				if (current.started) onDrag?.(event.nativeEvent, info);
				current.previous = {
					x: event.clientX,
					y: event.clientY,
				};
			},
			onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
				const current = gesture.current;
				if (current?.started) {
					onDragEnd?.(event.nativeEvent, panInfo(event, current.start, current.previous));
				}
				gesture.current = null;
				onPointerUp?.(event);
			},
			onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => {
				gesture.current = null;
				onPointerCancel?.(event);
			},
			onMouseEnter: (event: ReactMouseEvent<HTMLElement>) => {
				onMouseEnter?.(event);
				onHoverStart?.(event.nativeEvent);
			},
			onMouseLeave: (event: ReactMouseEvent<HTMLElement>) => {
				onMouseLeave?.(event);
				onHoverEnd?.(event.nativeEvent);
			},
		});
	});

export const motion = {
	create: createMotionComponent,
	article: createMotionComponent("article"),
	button: createMotionComponent("button"),
	div: createMotionComponent("div"),
	p: createMotionComponent("p"),
	span: createMotionComponent("span"),
};

export const AnimatePresence = ({
	children,
}: {
	readonly children?: ReactNode;
	readonly initial?: boolean;
	readonly mode?: string;
}) => children;
