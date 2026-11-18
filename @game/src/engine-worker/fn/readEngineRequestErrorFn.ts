import { match, P } from "ts-pattern";
import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { readEngineErrorCodeFn } from "~/engine-worker/fn/readEngineErrorCodeFn";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

const diagnosticFieldNames = new Map(
	Object.entries(Skb2.FailureField).map(([name, field]) => [
		field,
		name,
	]),
);

/** Only expected gameplay refusals become recoverable public errors; native defects remain fatal. */
export const readEngineRequestErrorFn = (
	error: EngineErrorSchema.Type,
): GameWorkerErrorSchema.Type | Error => {
	const code = readEngineErrorCodeFn(error);
	const rejection = match(code)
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
	const [, ...references] = Array.isArray(error) ? error : [];
	if (rejection === null)
		return new Error(`C++ engine failure 0x${code.toString(16)}.`, {
			cause:
				references.length === 0
					? error
					: {
							code,
							...Object.fromEntries(
								references.map(([field, value]) => [
									diagnosticFieldNames.get(field) ?? field,
									value,
								]),
							),
						},
		});
	const tag = Object.entries(EngineErrorCode).find(([, value]) => value === code)?.[0];
	const readReferenceFn = (field: (typeof Skb2.FailureField)[keyof typeof Skb2.FailureField]) =>
		references.findLast(([id]) => id === field)?.[1];
	const fields = Skb2.FailureField;
	const itemId =
		readReferenceFn(fields.itemId) ??
		readReferenceFn(fields.ownerItemId) ??
		readReferenceFn(fields.entityId);
	const productionUid = readReferenceFn(fields.productionUid);
	return {
		...rejection,
		...(typeof itemId === "number" && Number.isSafeInteger(itemId) && itemId > 0
			? {
					itemId,
				}
			: {}),
		...(typeof productionUid === "number"
			? {
					productionUid,
				}
			: {}),
		...(tag?.endsWith("Error")
			? {
					domainTag: tag,
				}
			: {}),
	};
};
