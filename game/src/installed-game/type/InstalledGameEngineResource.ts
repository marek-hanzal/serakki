import { type GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { type Game } from "~/installed-game/type/Game";
/** Installed-package resource used by routes and durable lifecycle operations. */
export type InstalledGameEngineResource = GameEngineResource<Game>;
