import { Context, type Effect } from "effect";

interface SpringOptions {
	readonly damping: number;
	readonly mass: number;
	readonly restDelta: number;
	readonly restSpeed: number;
	readonly stiffness: number;
	readonly velocity?: number;
}

export namespace AnimationDriver {
	export interface Control {
		readonly stopFx: Effect.Effect<void, never, never>;
	}

	export interface Spring {
		readonly closeFx: Effect.Effect<void, never, never>;
		readonly setTargetFx: (value: number) => Effect.Effect<void, never, never>;
	}

	export type Curve =
		| {
				readonly kind: "ease-in-out";
		  }
		| {
				readonly kind: "linear";
		  }
		| {
				readonly bounce: number;
				readonly kind: "spring";
		  };
}

export interface AnimationDriver {
	readonly createSpringFx: (props: {
		readonly initialValue: number;
		readonly onUpdateFn: (value: number) => void;
		readonly options: SpringOptions;
	}) => Effect.Effect<AnimationDriver.Spring, never, never>;
	readonly startTweenFx: (props: {
		readonly curve?: AnimationDriver.Curve;
		readonly delayMs?: number;
		readonly durationMs: number;
		readonly from: number;
		readonly onCompleteFn?: () => void;
		readonly onUpdateFn: (value: number) => void;
		readonly repeat?: number;
		readonly to: number;
	}) => Effect.Effect<AnimationDriver.Control, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

export const AnimationDriver = Context.Service<AnimationDriver>("AnimationDriver");
