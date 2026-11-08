import { z } from "zod";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

const envelopeSchema = GameWorkerErrorSchema.pick({
	code: true,
	message: true,
});

// Native typed owners project these records directly through JSON. Repeating every
// domain error shape here would create a second, independently maintained error model.
const domainDataSchema = z.record(z.string(), z.unknown());

/** Internal Rust diagnostics retain domain values without widening the client error protocol. */
export const RustErrorSchema = z.union([
	envelopeSchema.extend({
		domainTag: z.enum([
			"RuntimeInvalidError",
			"RuntimeNotEmptyError",
			"ActionLineUnavailableError",
			"CheatModeDisabledError",
			"CheatItemPositionUnavailableError",
			"BoardItemReferenceConflictError",
			"RevisionConflictError",
			"IdentityReplayError",
			"ItemNotFoundError",
			"ProductionLineNotFoundError",
			"CounterEvaluationError",
			"ConditionEvaluationError",
			"LightingLocationError",
			"OutcomeContextError",
			"OrderReferenceError",
			"AtmosphereTransitionError",
			"JobNotFoundError",
			"JobNotReadyError",
			"LineRunUnavailableError",
			"OrderUnavailableError",
			"MoveBlockedError",
			"PlacementUnavailableError",
			"SpaceNotFoundError",
			"InputRunPlanInvalidError",
			"JobOwnerBusyError",
			"DropDestinationUnavailableError",
		]),
		domainData: domainDataSchema,
	}),
	envelopeSchema.extend({
		domainTag: z.literal("InteractionUnavailableError"),
		// SubjectChanged is complete; unavailable gates still lack the deciding Rule/hint.
		domainData: domainDataSchema.optional(),
	}),
	envelopeSchema.extend({
		domainTag: z.undefined().optional(),
		domainData: z.undefined().optional(),
	}),
]);
export type RustErrorSchema = typeof RustErrorSchema;
export namespace RustErrorSchema {
	export type Type = z.infer<RustErrorSchema>;
}
