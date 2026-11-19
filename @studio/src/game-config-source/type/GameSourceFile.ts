import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Complete project configuration and the snapshot path owning its diagnostics. */
export interface GameSourceFile {
	readonly path: string;
	readonly value: GameConfigSchema.Type;
}
