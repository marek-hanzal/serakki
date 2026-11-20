import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { CircleStop, Clock, Play } from "lucide-react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import type { ReactNode } from "react";
import { useItemLineCountdown } from "~/item-detail/ui/useItemLineCountdown";
import { useItemLineWorkController } from "~/item-detail/ui/useItemLineWorkController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";

interface ItemLineWorkControlsProps extends useItemLineWorkController.Props {
	readonly runtimeMs: number;
	readonly canActivate: boolean;
	readonly running: boolean;
}

const workButtonClassName =
	"flex h-[var(--ak-item-detail-line-work-height)] min-w-[var(--ak-item-detail-line-work-height)] items-center justify-center gap-2 rounded-lg px-2 text-muted transition-colors duration-300 ease-out hover:bg-surface-raised/50 hover:text-accent hover:no-underline";

/** Collapsing width moves adjacent controls smoothly; exiting controls cannot accept clicks. */
const WorkGroup = ({ children }: { readonly children: ReactNode }) => {
	const present = useIsPresent();
	return (
		<motion.div
			className="overflow-hidden"
			initial={{
				width: 0,
				opacity: 0,
			}}
			animate={{
				width: "auto",
				opacity: 1,
			}}
			exit={{
				width: 0,
				opacity: 0,
			}}
			transition={{
				duration: 0.25,
				ease: "easeInOut",
			}}
			inert={!present}
		>
			<div className="flex w-max items-center whitespace-nowrap">{children}</div>
		</motion.div>
	);
};

/** Scopes live countdown updates to the displayed job. */
const ItemLineCountdown = ({
	jobId,
	widthCh,
}: Pick<useItemLineWorkController.Props, "jobId"> & {
	readonly widthCh: number;
}) => {
	const remaining = useItemLineCountdown(jobId);
	return (
		<span
			className="inline-block shrink-0 text-right tabular-nums"
			style={{
				minWidth: `${widthCh}ch`,
			}}
			data-ui="ItemLineCountdown"
		>
			{remaining}
		</span>
	);
};

export const ItemLineWorkControls = ({
	runtimeMs,
	canActivate,
	running,
	...props
}: ItemLineWorkControlsProps) => {
	const { translate } = useGameTranslation();

	const controller = useItemLineWorkController(props);
	const active = props.jobId !== undefined;
	const durationLabel = translate(
		formatDurationFn(runtimeMs, runtimeMs === 0 ? "duration" : "countdown"),
	);
	const timeWidthCh = Math.max(6, durationLabel.length);
	return (
		<div
			className="flex items-center gap-2 rounded-lg bg-surface/50 p-1"
			data-ui="ItemLineWorkControls"
		>
			<AnimatePresence initial={false}>
				{active ? (
					<WorkGroup key="abort">
						<Tooltip
							disabled={props.disabled}
							content={translate(
								"Stop this batch and throw it away. Materials already used are lost.",
							)}
						>
							<LinkButton
								data-action="abort production"
								className={`${workButtonClassName} w-[var(--ak-item-detail-line-work-height)] px-0`}
								disabled={controller.cancelJobDisabled}
								cursorIntent={controller.pending ? "wait" : undefined}
								onClick={controller.cancelJobFn}
								data-ui="ItemLineAbort"
							>
								<CircleStop className="size-6" />
							</LinkButton>
						</Tooltip>
					</WorkGroup>
				) : null}
				{canActivate ? (
					<WorkGroup key="activation">
						<Tooltip content={translate("Start this recipe.")}>
							<span
								className="grid size-[var(--ak-item-detail-line-work-height)] shrink-0 place-items-center rounded-full border border-accent/45 bg-accent/15 text-accent transition-[color,background-color,border-color] duration-200 ease-out group-hover/production-row:border-accent group-hover/production-row:bg-accent group-hover/production-row:text-accent-contrast"
								{...readDataUiFn({
									dataUi: "ItemLineActivationCue",
									state: {
										intent: "start",
									},
								})}
							>
								<Play className="pointer-events-none size-4.5 translate-x-px fill-current" />
							</span>
						</Tooltip>
					</WorkGroup>
				) : null}
				{!active ? (
					<WorkGroup key="duration">
						<span
							className="inline-flex h-[var(--ak-item-detail-line-work-height)] shrink-0 items-center gap-2 px-2 text-base text-muted tabular-nums"
							data-ui="ItemLineDuration"
						>
							<Clock className="size-6 shrink-0" />
							<span
								className="inline-block text-right"
								style={{
									minWidth: `${timeWidthCh}ch`,
								}}
							>
								{durationLabel}
							</span>
						</span>
					</WorkGroup>
				) : null}
				{active ? (
					<WorkGroup key="active">
						<Tooltip
							disabled={props.disabled}
							content={translate(
								"One batch is in progress. This is how long it has left.",
							)}
						>
							<span
								className="flex h-[var(--ak-item-detail-line-work-height)] items-center gap-2 px-2 text-base text-muted tabular-nums transition-colors duration-300 data-[ui-running=true]:text-accent"
								{...readDataUiFn({
									dataUi: "ItemLineActiveCount",
									state: {
										running,
									},
								})}
							>
								<Clock className="size-6 shrink-0" />
								<ItemLineCountdown
									jobId={props.jobId}
									widthCh={timeWidthCh}
								/>
							</span>
						</Tooltip>
					</WorkGroup>
				) : null}
			</AnimatePresence>
		</div>
	);
};
