import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ItemDetailDefault } from "~/item-detail/ui/ItemDetailDefault";
import { ItemDetailSimple } from "~/item-detail/ui/ItemDetailSimple";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";
import { useItemDetailContentController } from "~/item-detail/ui/useItemDetailContentController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match, P } from "ts-pattern";
import { AnimatePresence, motion } from "motion/react";

interface ItemDetailSceneProps extends useItemDetailSceneController.Props {
	readonly disabled: boolean;
}

/** Exiting content cannot issue commands from its retained projection. */
const ItemDetailContent = ({
	detail,
	target,
	stale,
	disabled,
}: useItemDetailPresentation.Props & {
	readonly disabled: boolean;
}) => {
	const { translate } = useGameTranslation();

	const controller = useItemDetailContentController({
		ui: detail?.ui,
		disabled,
	});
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
					ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
					stale={stale}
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
			{content}
		</motion.div>
	);
};

/** Composes the shared item frame and its player-facing sections. */
export const ItemDetailScene = ({ disabled, target }: ItemDetailSceneProps) => {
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
			<div
				className="grid min-h-0 flex-1 overflow-auto [container-type:size]"
				{...readDataUiFn({
					dataUi: "ItemDetailPanel",
					state: {
						interface: presentation.detail?.ui,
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
						target={presentation.target}
						detail={presentation.detail}
						stale={presentation.stale}
						disabled={disabled || presentation.pending}
					/>
				</AnimatePresence>
			</div>
		</div>
	);
};
