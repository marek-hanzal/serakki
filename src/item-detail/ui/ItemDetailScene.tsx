import { Scrollable } from "~/ui/ui/Scrollable";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ItemDetailDefault } from "~/item-detail/ui/ItemDetailDefault";
import { ItemDetailSimple } from "~/item-detail/ui/ItemDetailSimple";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";
import { useItemDetailContentController } from "~/item-detail/ui/useItemDetailContentController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match, P } from "ts-pattern";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef, type RefObject } from "react";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";

interface ItemDetailSceneProps extends useItemDetailSceneController.Props {
	readonly disabled: boolean;
	readonly generation: number;
}

/** Exiting content cannot issue commands from its retained projection. */
const ItemDetailContent = ({
	detail,
	target,
	stale,
	disabled,
	generation,
	presentedTargetRef,
}: useItemDetailPresentation.Props & {
	readonly disabled: boolean;
	readonly generation: number;
	readonly presentedTargetRef: RefObject<string | undefined>;
}) => {
	const { translate } = useGameTranslation();

	const controller = useItemDetailContentController({
		ui: detail?.ui,
		disabled,
		target,
		generation,
		presentedTargetRef,
	});
	const intent = useMemo(
		() => ({
			canSubmitFn: controller.canSubmitFn,
		}),
		[
			controller.canSubmitFn,
		],
	);
	const content = match(detail)
		.with(
			{
				ui: "default",
			},
			(detail) => (
				<ItemDetailDefault
					detail={detail}
					disabled={controller.disabled}
					stale={stale}
					target={target}
				/>
			),
		)
		.with(
			{
				ui: P.union("simple", "direct"),
			},
			(detail) => (
				<ItemDetailSimple
					detail={detail}
					disabled={controller.disabled}
					stale={stale}
					target={target}
				/>
			),
		)
		.otherwise(() => (
			<h2 className="p-6 text-2xl font-semibold">{translate("Item unavailable")}</h2>
		));
	return (
		<motion.div
			ref={controller.contentRef}
			className="min-w-0 [grid-area:1/1]"
			initial={{
				opacity: 0,
			}}
			animate={{
				opacity: stale ? 0.45 : 1,
			}}
			exit={{
				opacity: 0,
			}}
			transition={{
				duration: 0.12,
			}}
			inert={controller.disabled}
			{...readDataUiFn({
				dataUi: "ItemDetailContent",
				state: {
					present: controller.present,
					stale,
				},
			})}
		>
			<ItemDetailIntentContext.Provider value={intent}>
				{content}
			</ItemDetailIntentContext.Provider>
		</motion.div>
	);
};

/** Default retains a native scroll offset; browser anchoring must not follow animated outgoing rows. */
export const ItemDetailScene = ({ disabled, target, generation }: ItemDetailSceneProps) => {
	// The visible Detail retains this history across its keyed content transitions.
	const presentedTargetRef = useRef<string | undefined>(undefined);
	const controller = useItemDetailSceneController({
		target,
	});
	const presentation = useItemDetailPresentation({
		target,
		detail: controller.detail,
		stale: controller.stale,
	});
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			data-ui="ItemDetailScene"
		>
			<Scrollable
				fade="bottom"
				className="grid min-h-0 flex-1 [container-type:size] data-[ui-interface=default]:[background:var(--ak-default-detail-background)] data-[ui-interface=default]:[overflow-anchor:none]"
				{...readDataUiFn({
					dataUi: "ItemDetailPanel",
					state: {
						interface: "default",
						itemUi: presentation.detail?.ui,
						stale: presentation.stale,
						pending: presentation.pending,
					},
				})}
			>
				<AnimatePresence
					initial={false}
					mode="wait"
				>
					<ItemDetailContent
						key={presentation.key}
						presentedTargetRef={presentedTargetRef}
						generation={generation}
						target={presentation.target}
						detail={presentation.detail}
						stale={presentation.stale}
						disabled={disabled || presentation.pending}
					/>
				</AnimatePresence>
			</Scrollable>
		</div>
	);
};
