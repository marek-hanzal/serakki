import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { ItemLineBlockingHint } from "~/item-detail/type/ItemLineBlockingHint";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { isMatching } from "ts-pattern";
import { SectionEnd } from "~/primitive/ui/SectionEnd";
import { Info } from "lucide-react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemLineBackdrop } from "~/item-detail/ui/ItemLineBackdrop";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { ItemLineWorkControls } from "~/item-detail/ui/ItemLineWorkControls";
import { ItemProductionRow } from "~/item-detail/ui/ItemProductionRow";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

const linePresenceMotion = {
	initial: {
		height: 0,
		opacity: 0,
	},
	animate: {
		height: "auto",
		opacity: 1,
	},
	exit: {
		height: 0,
		opacity: 0,
	},
	transition: {
		duration: 0.3,
		ease: "easeInOut" as const,
	},
};

interface ItemLineProps extends useItemLineMakeController.Props {
	readonly ownerItemUid: IdSchema.Type;
	readonly line: ProductionLineSchema.Type;
	readonly makeDisabled: boolean;
	readonly materialVisualAvailable: boolean;
	readonly playReady: boolean;
	readonly ruleDisabled: boolean;
	readonly blockingHint?: ItemLineBlockingHint;
	/** The displayed projection of this exact Line; command receipts never supply gameplay progress. */
	readonly projected?: GameViewSchema.DetailLine;
}

const ItemLine = ({
	line,
	makeDisabled,
	materialVisualAvailable,
	playReady,
	ruleDisabled,
	blockingHint,
	projected,
	...props
}: ItemLineProps) => {
	const game = useGameEngine();
	const { translateHintFn } = useGamePackTranslation();

	const present = useIsPresent();
	const disabled = props.disabled || !present || ruleDisabled;
	const controller = useItemLineMakeController({
		ownerItemId: props.ownerItemId,
		productionUid: props.productionUid,
		disabled: disabled || makeDisabled,
	});
	const work = projected?.work;
	let progress: number | undefined;
	if (work?.durationMs !== undefined && work.remainingMs !== undefined)
		progress = work.durationMs === 0 ? 1 : 1 - work.remainingMs / work.durationMs;
	const canActivate =
		!disabled && !makeDisabled && playReady && !controller.pending && !ruleDisabled;
	const colorAvailable = !ruleDisabled && (line.input.length === 0 || materialVisualAvailable);
	return (
		<motion.div
			{...linePresenceMotion}
			layout="position"
			className="overflow-hidden border-t border-line first:border-t-0"
			data-ui="ItemLinePresence"
			inert={!present}
		>
			<ItemProductionRow
				line={line}
				activateFn={controller.makeFn}
				disabled={!canActivate}
				pending={controller.pending}
				colorAvailable={colorAvailable}
				ruleDisabled={ruleDisabled}
				backdrop={
					line.artwork === undefined ? null : (
						<ItemLineBackdrop
							sourceUrl={game.getResourceUrlFn(line.artwork)}
							progress={progress}
							colorAvailable={colorAvailable}
							ruleDisabled={ruleDisabled}
						/>
					)
				}
				actions={
					<ItemLineWorkControls
						canActivate={canActivate}
						runtimeMs={line.runtimeMs}
						ownerItemId={props.ownerItemId}
						productionUid={line.uid}
						projected={projected}
						disabled={disabled}
					/>
				}
				inputs={
					line.ui === "default" ? (
						<ItemLineInputs
							alignment="start"
							ownerItemId={props.ownerItemId}
							line={line}
							projected={projected}
							disabled={disabled}
							ruleDisabled={ruleDisabled}
						/>
					) : null
				}
				overlay={
					<AnimatePresence
						initial={false}
						mode="wait"
					>
						{ruleDisabled && blockingHint !== undefined ? (
							<motion.div
								key={blockingHint.hint}
								initial={{
									opacity: 0,
								}}
								animate={{
									opacity: 1,
								}}
								exit={{
									opacity: 0,
								}}
								transition={{
									duration: 0.25,
									ease: "easeInOut",
								}}
								className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-16 py-6"
								data-ui="ItemLineBlockingHints"
							>
								<p className="flex max-w-3xl items-center gap-4 rounded-xl bg-surface/90 px-6 py-4 text-center text-2xl leading-relaxed font-semibold text-accent">
									<Info className="size-8 shrink-0" />
									<span className="whitespace-pre-wrap">
										{translateHintFn(
											props.ownerItemUid,
											blockingHint.conditionUid,
											blockingHint.hint,
										)}
									</span>
								</p>
							</motion.div>
						) : null}
					</AnimatePresence>
				}
			/>
		</motion.div>
	);
};

/** Lists one displayed Detail's Lines; each row receives its own Line projection. */
export const ItemLines = ({
	detail,
	ownerItemId,
	disabled,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly disabled: boolean;
}) => {
	const { translate } = useGameTranslation();
	// Work identities belong to the displayed Detail, including its retained visual handoff.
	const projectedLines = isMatching(
		{
			target: {
				kind: "live",
				itemId: ownerItemId,
			},
		},
		detail.projection,
	)
		? detail.projection.lines
		: [];
	return (
		<section data-ui="ItemLines">
			<AnimatePresence initial={false}>
				{detail.lines.map((line) => (
					<ItemLine
						key={`line:${line.uid}`}
						line={line}
						ownerItemUid={detail.itemUid}
						ruleDisabled={detail.disabledLineUids.includes(line.uid)}
						materialVisualAvailable={detail.materialVisualAvailableLineUids.includes(
							line.uid,
						)}
						playReady={detail.playReadyLineUids.includes(line.uid)}
						blockingHint={detail.lineBlockingHints[line.uid]}
						productionUid={line.uid}
						ownerItemId={ownerItemId}
						disabled={disabled}
						makeDisabled={!detail.canMake}
						projected={projectedLines.find(
							(candidate) => candidate.productionUid === line.uid,
						)}
					/>
				))}
				{detail.lines.length > 0 ? (
					<motion.div
						key="end"
						{...linePresenceMotion}
						className="overflow-hidden"
					>
						<div
							className="p-6"
							data-ui="ItemLinesEnd"
						>
							<SectionEnd>{translate("That's all for now.")}</SectionEnd>
						</div>
					</motion.div>
				) : null}
			</AnimatePresence>
		</section>
	);
};
