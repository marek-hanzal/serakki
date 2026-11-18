import {
	createElement,
	forwardRef,
	type CSSProperties,
	type ComponentPropsWithoutRef,
	type ElementType,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
} from "react";

interface MockMotionValue<T> {
	get: () => T;
	set: (value: T) => void;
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

interface MotionOnlyProps {
	readonly animate?: unknown;
	readonly exit?: unknown;
	readonly initial?: unknown;
	readonly layout?: unknown;
	readonly transition?: unknown;
	readonly onAnimationComplete?: () => void;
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

const createMotionComponent = <TElement extends ElementType>(element: TElement) =>
	forwardRef<HTMLElement, MockMotionProps<TElement>>(function MockMotionComponent(
		{
			animate: animateTarget,
			exit: _exit,
			initial: _initial,
			layout: _layout,
			transition: _transition,
			onAnimationComplete,
			style,
			...props
		},
		ref,
	) {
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
