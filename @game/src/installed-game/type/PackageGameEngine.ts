import { type GameEngine } from "~/playable-game/type/GameEngine";
import { type Game } from "~/installed-game/type/Game";
/** Installed-package capability exposed to mounted Game presentation. */
export type PackageGameEngine = GameEngine<Game>;
