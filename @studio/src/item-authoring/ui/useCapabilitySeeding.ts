import { useCallback, useLayoutEffect, useRef } from "react";
import type { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import { InteractionDraftDefault } from "~studio/item-authoring/ui/InteractionDraftDefault";

export namespace useCapabilitySeeding {
	export interface Props {
		/** The capability the form route asked to enable; seeded once per draft session. */
		readonly enableCapability?: OptionalCapability;
		readonly createFn: ReturnType<typeof useStudioUidCreation>["createFn"];
		readonly updateFn: (update: (current: FormValues) => FormValues) => void;
	}
	export interface Output {
		readonly enableIntervalFn: () => void;
		readonly enableProductionFn: () => void;
	}
}

/**
 * Enables optional Item capabilities in the Item draft, once from the form route and on demand
 * from section controls; an already configured capability stays unchanged.
 */
export const useCapabilitySeeding = ({
	enableCapability,
	createFn,
	updateFn,
}: useCapabilitySeeding.Props): useCapabilitySeeding.Output => {
	const enableIntervalFn = useCallback(
		() =>
			void createFn((intervalUid) =>
				updateFn((current) =>
					current.interval === undefined
						? {
								...current,
								interval: [
									{
										uid: intervalUid,
										intervalMs: 5000,
										type: "sequence",
										outcome: [],
									},
								],
							}
						: current,
				),
			),
		[
			createFn,
			updateFn,
		],
	);
	const enableProductionFn = useCallback(
		() =>
			updateFn((current) =>
				current.production === undefined
					? {
							...current,
							production: {
								lines: [],
							},
						}
					: current,
			),
		[
			updateFn,
		],
	);
	const enableInteractionFn = useCallback(
		(direction: "apply" | "receive") =>
			void createFn((interactionUid) =>
				updateFn((current) =>
					current.interactions?.some(({ on }) => on === direction)
						? current
						: {
								...current,
								interactions: [
									...(current.interactions ?? []),
									{
										...structuredClone(InteractionDraftDefault),
										on: direction,
										uid: interactionUid,
									},
								],
							},
				),
			),
		[
			createFn,
			updateFn,
		],
	);
	const seededRef = useRef(false);
	useLayoutEffect(() => {
		if (seededRef.current || enableCapability === undefined) return;
		seededRef.current = true;
		switch (enableCapability) {
			case "production":
				enableProductionFn();
				return;
			case "interval":
				enableIntervalFn();
				return;
			case "apply":
			case "receive":
				enableInteractionFn(enableCapability);
				return;
			default:
				enableCapability satisfies never;
		}
	}, [
		enableCapability,
		enableProductionFn,
		enableIntervalFn,
		enableInteractionFn,
	]);
	return {
		enableIntervalFn,
		enableProductionFn,
	};
};
