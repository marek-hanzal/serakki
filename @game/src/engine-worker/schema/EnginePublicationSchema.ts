import { z } from "zod";
import { EngineWorkerPublishedViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** One native `publication.read`: the view and the publication stamps its consumption returns. */
export const EnginePublicationSchema = z.strictObject({
	readSequence: NonNegativeIntegerSchema,
	viewRevision: NonNegativeIntegerSchema,
	simulationStep: NonNegativeIntegerSchema,
	reset: z.boolean(),
	resetRevision: NonNegativeIntegerSchema,
	liveCurrentSpaceChanged: z
		.strictObject({
			sequence: NonNegativeIntegerSchema,
		})
		.nullable(),
	view: EngineWorkerPublishedViewSchema,
});
