import type { readLineBlockingHintFn } from "~/item-detail-read/fn/readLineBlockingHintFn";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { Info, Star } from "lucide-react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemLineBackdrop } from "~/item-detail/ui/ItemLineBackdrop";
import { useItemLineDefaultController } from "~/item-detail/ui/useItemLineDefaultController";
import { useItemLinesStatus } from "~/item-detail/ui/useItemLinesStatus";
import type { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { LinkButton } from "~/ui/ui/LinkButton";
import { ItemLineWorkControls } from "~/item-detail/ui/ItemLineWorkControls";
import { ItemProductionRow } from "~/item-detail/ui/ItemProductionRow";
import { useItemLineProgress } from "~/item-detail/ui/useItemLineProgress";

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
	readonly line: Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>;
	readonly runtimeMs: ItemLineUse["runtimeMs"] | undefined;
	readonly allowDefaultSelection: boolean;
	readonly makeDisabled: boolean;
	readonly materialVisualAvailable: boolean;
	readonly queueReady: boolean;
	readonly playReady: boolean;
	readonly ruleDisabled: boolean;
	readonly blockingHint?: readLineBlockingHintFn.Result;
	readonly status?: readItemLineStatusesFn.Status;
}

interface ItemLineProgressBackdropProps extends useItemLineProgress.Props {
	readonly artworkId: IdSchema.Type;
	readonly colorAvailable: boolean;
	readonly ruleDisabled: boolean;
}

/** Keeps ticking progress separate from the line's work identity and availability. */
const ItemLineProgressBackdrop = ({
	ownerItemId,
	executionUid,
	lineUid,
	artworkId,
	colorAvailable,
	ruleDisabled,
}: ItemLineProgressBackdropProps) => {
	const game = useGameEngine();
	const { progress } = useItemLineProgress({
		ownerItemId,
		executionUid,
		lineUid,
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
	allowDefaultSelection,
	makeDisabled,
	materialVisualAvailable,
	queueReady,
	playReady,
	ruleDisabled,
	blockingHint,
	status,
	...props
}: ItemLineProps) => {
	const { translate } = useGameTranslation();
	const { translateHintFn } = useGamePackTranslation();

	const present = useIsPresent();
	const disabled = props.disabled || !present || ruleDisabled;
	const controller = useItemLineMakeController({
		ownerItemId: props.ownerItemId,
		executionUid: props.executionUid,
		disabled: disabled || makeDisabled,
	});
	const defaultController = useItemLineDefaultController({
		ownerItemId: props.ownerItemId,
		productionUid: line.sourceUid,
		executionUid: props.executionUid,
		authoredDefault: line.default,
		disabled,
	});
	const state = status?.state ?? "idle";
	const canActivate =
		!disabled &&
		!makeDisabled &&
		queueReady &&
		!controller.pending &&
		props.ownerItemId !== undefined &&
		!ruleDisabled;
	const colorAvailable =
		!ruleDisabled &&
		(!line.input.some((input) => input.type === "materials") || materialVisualAvailable);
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
				activateFn={props.ownerItemId === undefined ? undefined : controller.makeFn}
				disabled={!canActivate}
				pending={controller.pending}
				colorAvailable={colorAvailable}
				ruleDisabled={ruleDisabled}
				backdrop={
					line.artwork === undefined ? null : (
						<ItemLineProgressBackdrop
							ownerItemId={props.ownerItemId}
							executionUid={line.uid}
							lineUid={line.lineUid}
							artworkId={line.artwork}
							colorAvailable={colorAvailable}
							ruleDisabled={ruleDisabled}
						/>
					)
				}
				leadingControl={
					allowDefaultSelection ? (
						<Tooltip
							disabled={ruleDisabled}
							content={
								defaultController.selected
									? translate("Stop using this as the item's default recipe.")
									: translate("Make this the item's default recipe.")
							}
						>
							<LinkButton
								data-action="toggle default production line"
								className="grid size-14 shrink-0 place-items-center rounded-lg text-muted transition-[color,background-color,opacity] duration-300 hover:bg-surface-raised/50 data-[ui-selected=false]:opacity-60 data-[ui-selected=true]:text-accent"
								disabled={defaultController.disabled}
								cursorIntent={defaultController.pending ? "wait" : undefined}
								onClick={defaultController.toggleFn}
								{...readDataUiFn({
									dataUi: "ItemLineDefault",
									state: {
										selected: defaultController.selected,
									},
								})}
							>
								<Star className="size-8" />
							</LinkButton>
						</Tooltip>
					) : null
				}
				actions={
					<ItemLineWorkControls
						canActivate={canActivate}
						playReady={playReady && state === "idle"}
						runtimeMs={runtimeMs}
						ownerItemId={props.ownerItemId}
						executionUid={line.uid}
						jobId={status?.jobId}
						queued={status?.queued ?? 0}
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
							ownerItemUid={props.ownerItemUid}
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
											blockingHint.ruleSetUid,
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

/** Accepted work retains only its captured identity and controls; it is not a new Production binding. */
const DetachedJob = ({
	job,
	ownerItemId,
	ownerItemUid,
	disabled,
	status,
}: {
	readonly job: useItemDetailSceneController.DetachedJob;
	readonly ownerItemId?: IdSchema.Type;
	readonly ownerItemUid: IdSchema.Type;
	readonly disabled: boolean;
	readonly status?: readItemLineStatusesFn.Status;
}) => {
	const present = useIsPresent();
	return (
		<motion.div
			{...linePresenceMotion}
			layout="position"
			className="overflow-hidden border-t border-line first:border-t-0"
			data-ui="ItemDetachedJob"
			inert={!present}
		>
			<ItemProductionRow
				line={{
					...job.line,
					uid: job.executionUid,
					lineUid: job.line.uid,
					ui: "default",
				}}
				disabled
				pending={false}
				colorAvailable={!job.ruleDisabled}
				ruleDisabled={job.ruleDisabled}
				inputs={
					<ItemLineInputs
						layout="strip"
						alignment="start"
						ownerItemId={ownerItemId}
						ownerItemUid={ownerItemUid}
						line={{
							uid: job.executionUid,
							lineUid: job.line.uid,
							input: job.line.input,
						}}
						disabled
						ruleDisabled={job.ruleDisabled}
					/>
				}
				actions={
					<ItemLineWorkControls
						canActivate={false}
						playReady={false}
						runtimeMs={job.durationMs}
						ownerItemId={ownerItemId}
						executionUid={job.executionUid}
						jobId={job.jobId}
						queued={0}
						running={status?.state === "running"}
						disabled={disabled || !present || job.ruleDisabled}
					/>
				}
			/>
		</motion.div>
	);
};

export const ItemLines = ({
	lines,
	detachedJobs,
	allowDefaultSelection,
	disabledLineUids,
	lineRuntimeMs,
	lineBlockingHints,
	materialVisualAvailableLineUids,
	queueReadyLineUids,
	playReadyLineUids,
	ownerItemId,
	ownerItemUid,
	disabled,
	makeDisabled,
}: {
	readonly lines: useItemDetailSceneController.Detail["lines"];
	readonly detachedJobs: readonly useItemDetailSceneController.DetachedJob[];
	readonly allowDefaultSelection: boolean;
	readonly disabledLineUids: readonly string[];
	readonly lineRuntimeMs: Readonly<Record<string, ItemLineUse["runtimeMs"] | undefined>>;
	readonly lineBlockingHints: Readonly<Record<string, readLineBlockingHintFn.Result | undefined>>;
	readonly materialVisualAvailableLineUids: readonly string[];
	readonly queueReadyLineUids: readonly string[];
	readonly playReadyLineUids: readonly string[];
	readonly ownerItemId?: IdSchema.Type;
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
						runtimeMs={lineRuntimeMs[line.uid]}
						allowDefaultSelection={allowDefaultSelection}
						ruleDisabled={disabledLineUids.includes(line.uid)}
						materialVisualAvailable={materialVisualAvailableLineUids.includes(line.uid)}
						queueReady={queueReadyLineUids.includes(line.uid)}
						playReady={playReadyLineUids.includes(line.uid)}
						blockingHint={lineBlockingHints[line.uid]}
						executionUid={line.uid}
						ownerItemId={ownerItemId}
						disabled={disabled}
						makeDisabled={makeDisabled}
						status={statuses.find(
							(status) =>
								status.executionUid === line.uid && status.lineUid === line.lineUid,
						)}
					/>
				))}
				{detachedJobs.map((job) => (
					<DetachedJob
						key={`job:${job.jobId}`}
						job={job}
						status={statuses.find(
							(status) =>
								status.executionUid === job.executionUid &&
								status.jobId === job.jobId,
						)}
						ownerItemId={ownerItemId}
						ownerItemUid={ownerItemUid}
						disabled={disabled}
					/>
				))}
				{lines.length > 0 || detachedJobs.length > 0 ? (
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
