import type { z } from "zod";
import type { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import type { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** The harness mounts one Board and can independently watch an exact Item in Detail. */
export type View = {
	readonly mountFn: () => void;
	readonly watchFn: (itemId: number | null) => number;
	readonly contextFn: () => z.infer<typeof EngineWorkerContextSchema>;
	readonly readFn: (
		previousBoard?: GameViewSchema.Board,
	) => z.infer<typeof EnginePublicationSchema>;
	readonly consumeFn: (publication: z.infer<typeof EnginePublicationSchema>) => void;
};
