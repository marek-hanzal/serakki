// long-file: 260 lines; one production-line list: presence motion, per-line make admission, progress backdrop and blocking hint render one Detail line projection.
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { ItemLineBlockingHint } from "~/item-detail/type/ItemLineBlockingHint";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { SectionEnd } from "~/primitive/ui/SectionEnd";
import { Info } from "lucide-react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemLineBackdrop } from "~/item-detail/ui/ItemLineBackdrop";
import { useItemLinesStatus } from "~/item-detail/ui/useItemLinesStatus";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { ItemLineWorkControls } from "~/item-detail/ui/ItemLineWorkControls";
import { ItemProductionRow } from "~/item-detail/ui/ItemProductionRow";
import { useItemLineProgress } from "~/item-detail/ui/useItemLineProgress";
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
	readonly runtimeMs: number;
	readonly makeDisabled: boolean;
	readonly materialVisualAvailable: boolean;
	readonly playReady: boolean;
	readonly ruleDisabled: boolean;
	readonly blockingHint?: ItemLineBlockingHint;
	readonly work?: GameViewSchema.DetailLine["work"];
}

interface ItemLineProgressBackdropProps extends useItemLineProgress.Props {
	readonly artworkId: IdSchema.Type;
	readonly colorAvailable: boolean;
	readonly ruleDisabled: boolean;
}

/** Keeps ticking progress separate from the line's work identity and availability. */
const ItemLineProgressBackdrop = ({
	ownerItemId,
	productionUid,
	artworkId,
	colorAvailable,
	ruleDisabled,
}: ItemLineProgressBackdropProps) => {
	const game = useGameEngine();
	const { progress } = useItemLineProgress({
		ownerItemId,
		productionUid,
	});
	return (
		<ItemLineBackdrop
			sourceUrl={game.getResourceUrlFn(artworkId)}
			progress={progress}
			colorAvailable={colorAvailable}
			ruleDisabled={ruleDisabled}
		/>
	);
};

const ItemLine = ({
	line,
	runtimeMs,
	makeDisabled,
	materialVisualAvailable,
	playReady,
	ruleDisabled,
	blockingHint,
	work,
	...props
}: ItemLineProps) => {
	const { translateHintFn } = useGamePackTranslation();

	const present = useIsPresent();
	const disabled = props.disabled || !present || ruleDisabled;
	const controller = useItemLineMakeController({
		ownerItemId: props.ownerItemId,
		productionUid: props.productionUid,
		disabled: disabled || makeDisabled,
	});
	const state = work?.status ?? "idle";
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
						<ItemLineProgressBackdrop
							ownerItemId={props.ownerItemId}
							productionUid={line.uid}
							artworkId={line.artwork}
							colorAvailable={colorAvailable}
							ruleDisabled={ruleDisabled}
						/>
					)
				}
				actions={
					<ItemLineWorkControls
						canActivate={canActivate}
						runtimeMs={runtimeMs}
						ownerItemId={props.ownerItemId}
						productionUid={line.uid}
						jobId={work?.jobId}
						running={state === "running"}
						disabled={disabled}
					/>
				}
				inputs={
					line.ui === "default" ? (
						<ItemLineInputs
							layout="strip"
							alignment="start"
							ownerItemId={props.ownerItemId}
							line={line}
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

export const ItemLines = ({
	lines,
	disabledLineUids,
	lineBlockingHints,
	materialVisualAvailableLineUids,
	playReadyLineUids,
	ownerItemId,
	ownerItemUid,
	disabled,
	makeDisabled,
}: {
	readonly lines: useItemDetailSceneController.Detail["lines"];
	readonly disabledLineUids: readonly IdSchema.Type[];
	readonly lineBlockingHints: Readonly<Record<IdSchema.Type, ItemLineBlockingHint | undefined>>;
	readonly materialVisualAvailableLineUids: readonly IdSchema.Type[];
	readonly playReadyLineUids: readonly IdSchema.Type[];
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly ownerItemUid: IdSchema.Type;
	readonly disabled: boolean;
	readonly makeDisabled: boolean;
}) => {
	const { translate } = useGameTranslation();

	const statuses = useItemLinesStatus(ownerItemId);
	return (
		<section data-ui="ItemLines">
			<AnimatePresence initial={false}>
				{lines.map((line) => (
					<ItemLine
						key={`line:${line.uid}`}
						line={line}
						ownerItemUid={ownerItemUid}
						runtimeMs={line.runtimeMs}
						ruleDisabled={disabledLineUids.includes(line.uid)}
						materialVisualAvailable={materialVisualAvailableLineUids.includes(line.uid)}
						playReady={playReadyLineUids.includes(line.uid)}
						blockingHint={lineBlockingHints[line.uid]}
						productionUid={line.uid}
						ownerItemId={ownerItemId}
						disabled={disabled}
						makeDisabled={makeDisabled}
						work={statuses.find((status) => status.productionUid === line.uid)?.work}
					/>
				))}
				{lines.length > 0 ? (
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
