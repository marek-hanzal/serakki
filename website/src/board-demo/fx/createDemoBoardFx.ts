import { Effect, Exit, Scope } from "effect";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { createDemoGameFx } from "../../demo-game/fx/createDemoGameFx";
import campfire from "../config/campfire.json";
import tools from "../config/tools.json";
import water from "../config/water.json";
import animals from "../config/animals.json";

export type DemoBoardKind = "campfire" | "tools" | "water" | "animals";

interface Props {
	readonly host: HTMLElement;
	readonly onFailureFn: () => void;
	readonly dragThreshold: number;
	readonly demo: DemoBoardKind;
}

const configurations = {
	campfire,
	tools,
	water,
	animals,
};

export interface DemoBoard {
	readonly closeFx: Effect.Effect<void>;
}

/** Acquires the real Engine and Pixi Board without desktop services or persistence. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	({ host, onFailureFn, dragThreshold, demo }: Props) =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const demoGame = yield* Effect.acquireRelease(
					createDemoGameFx({
						config: GameConfigSchema.parse(configurations[demo]),
						getResourceUrlFn: (uid) => `/media/board-demo/${uid}.webp`,
						onFailureFn,
					}),
					(created) => created.closeFx,
				);
				const textures = yield* Effect.acquireRelease(createTextureStoreFx(), (store) =>
					store.closeFx.pipe(Effect.orDie),
				);
				yield* Effect.acquireRelease(
					createMainRuntimeFx({
						dragThreshold,
						showGridLines: false,
						game: demoGame.game,
						host,
						onActivateFn: () => undefined,
						onDropFn: (command) => demoGame.game.runFn(dropItemFx(command)),
						textures,
					}),
					(runtime) => runtime.closeFx,
				);
				return {
					closeFx: Scope.close(scope, Exit.void),
				} satisfies DemoBoard;
			});
			return yield* Scope.provide(scope)(acquireFx).pipe(
				Effect.onExit((exit) =>
					Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
				),
			);
		}),
);
