import { Effect, Exit, Scope } from "effect";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import { createDemoGameFx } from "../../demo-game/fx/createDemoGameFx";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "../../playground/fn/readPlaygroundConfigFn";
import {
	readWebsiteTemplateFn,
	type WebsiteBoardSlot,
} from "../../playground/fn/readWebsiteTemplateFn";

export type DemoBoardKind = WebsiteBoardSlot;

interface Props {
	readonly host: HTMLElement;
	readonly onFailureFn: () => void;
	readonly dragThreshold: number;
	readonly demo: DemoBoardKind;
	readonly onActivateFn: (
		item: TileActorItem,
		intent: MainActivationIntent,
		origin: HTMLElement,
	) => void;
}

export interface DemoBoard {
	readonly closeFx: Effect.Effect<void>;
	readonly game: GameEngine;
}

/** Acquires the real Engine and Pixi Board without desktop services or persistence. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	({ host, onFailureFn, dragThreshold, demo, onActivateFn }: Props) =>
		Effect.gen(function* () {
			const templateUid = readWebsiteTemplateFn(websitePlayground.config, demo)?.uid;
			if (templateUid === undefined)
				return yield* Effect.fail(new Error(`Missing named Template ${demo}.`));
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const demoGame = yield* Effect.acquireRelease(
					createDemoGameFx({
						config: readPlaygroundConfigFn(websitePlayground.config, templateUid),
						resources: websitePlayground.resources,
						getResourceUrlFn: readWebsiteResourceUrlFn,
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
						onActivateFn,
						onDropFn: (command) => demoGame.game.runFn(dropItemFx(command)),
						textures,
					}),
					(runtime) => runtime.closeFx,
				);
				return {
					closeFx: Scope.close(scope, Exit.void),
					game: demoGame.game,
				} satisfies DemoBoard;
			});
			return yield* Scope.provide(scope)(acquireFx).pipe(
				Effect.onExit((exit) =>
					Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
				),
			);
		}),
);
