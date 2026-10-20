import type { Effect } from "effect";
import type { Container } from "pixi.js";

import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";

export interface DropFeedback {
	readonly container: Container;
	readonly clearFx: Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
	readonly renderFx: (props: {
		readonly color: number;
		readonly slot: {
			readonly x: number;
			readonly y: number;
		} | null;
		readonly surface: SurfaceLayout | null;
	}) => Effect.Effect<void, never, never>;
}
