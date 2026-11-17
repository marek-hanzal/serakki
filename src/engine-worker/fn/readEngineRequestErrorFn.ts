import { match, P } from "ts-pattern";
import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

/** Only expected gameplay refusals become recoverable public errors; native defects remain fatal. */
export const readEngineRequestErrorFn = (
	error: EngineErrorSchema.Type,
): GameWorkerErrorSchema.Type | Error => {
	const rejection = match(error.code)
		.returnType<Pick<GameWorkerErrorSchema.Type, "code" | "message"> | null>()
		.with(EngineErrorCode.InteractionBusy, () => ({
			code: "interaction-busy",
			message: "Another interaction owns the Item.",
		}))
		.with(EngineErrorCode.InteractionRetired, () => ({
			code: "interaction-retired",
			message: "The interaction no longer owns its source.",
		}))
		.with(
			P.union(EngineErrorCode.CheatsDisabled, EngineErrorCode.CheatModeDisabledError),
			() => ({
				code: "cheats-disabled",
				message: "Cheats are disabled.",
			}),
		)
		.with(
			P.union(
				EngineErrorCode.OwnerUnavailable,
				EngineErrorCode.ItemNotFoundError,
				EngineErrorCode.ItemHeldError,
			),
			() => ({
				code: "owner-unavailable",
				message: "The Item is no longer available for this operation.",
			}),
		)
		.with(
			P.union(
				EngineErrorCode.ControlUnavailable,
				EngineErrorCode.ProductionLineNotFoundError,
			),
			() => ({
				code: "control-unavailable",
				message: "The Line control is no longer available.",
			}),
		)
		.with(
			P.union(
				EngineErrorCode.StaleReference,
				EngineErrorCode.BoardItemReferenceConflictError,
				EngineErrorCode.RevisionConflictError,
			),
			() => ({
				code: "stale-reference",
				message: "The Item no longer has the selected identity and location.",
			}),
		)
		.with(
			P.union(
				EngineErrorCode.AdmissionRejected,
				EngineErrorCode.LineRunUnavailableError,
				EngineErrorCode.SpaceNotFoundError,
				EngineErrorCode.PlacementUnavailableError,
				EngineErrorCode.JobOwnerBusyError,
			),
			() => ({
				code: "admission-rejected",
				message: "The command cannot be admitted in the current world.",
			}),
		)
		.otherwise(() => null);
	if (rejection === null)
		return new Error(`C++ engine failure 0x${error.code.toString(16)}.`, {
			cause: error,
		});
	const tag = Object.entries(EngineErrorCode).find(([, value]) => value === error.code)?.[0];
	const itemId = error.itemId ?? error.ownerItemId ?? error.entityId;
	return {
		...rejection,
		...(typeof itemId === "number" && Number.isSafeInteger(itemId) && itemId > 0
			? {
					itemId,
				}
			: {}),
		...(typeof error.productionUid === "number"
			? {
					productionUid: error.productionUid,
				}
			: {}),
		...(tag?.endsWith("Error")
			? {
					domainTag: tag,
				}
			: {}),
	};
};
