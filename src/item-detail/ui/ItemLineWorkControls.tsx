import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { Clock, ListX, PackageSearch, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import type { ReactNode } from "react";
import { useItemLineCountdown } from "~/item-detail/ui/useItemLineCountdown";
import { useItemLineWorkController } from "~/item-detail/ui/useItemLineWorkController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { LinkButton } from "~/ui/ui/LinkButton";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";

interface ItemLineWorkControlsProps extends useItemLineWorkController.Props {
	readonly runtimeMs: LineSchema.Type["runtimeMs"];
	readonly queued: number;
	readonly running: boolean;
	readonly waitingMaterials: boolean;
}

const workButtonClassName =
	"flex h-14 min-w-14 items-center justify-center gap-3 rounded-lg px-4 text-muted transition-colors duration-300 ease-out hover:bg-surface-raised/50 hover:text-accent hover:no-underline";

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
			<div className="flex w-max items-center gap-3 whitespace-nowrap">{children}</div>
		</motion.div>
	);
};

/** Scopes live countdown updates to the displayed job. */
const ItemLineCountdown = ({ jobId }: Pick<useItemLineWorkController.Props, "jobId">) => {
	const remaining = useItemLineCountdown(jobId);
	return (
		<span
			className="inline-block shrink-0 text-right tabular-nums"
			data-ui="ItemLineCountdown"
		>
			{remaining}
		</span>
	);
};

export const ItemLineWorkControls = ({
	runtimeMs,
	queued,
	running,
	waitingMaterials,
	...props
}: ItemLineWorkControlsProps) => {
	const { translate } = useGameTranslation();

	const controller = useItemLineWorkController(props);
	const active = props.jobId !== undefined;
	return (
		<div
			className="flex items-center rounded-lg bg-surface/50 p-1.5"
			data-ui="ItemLineWorkControls"
		>
			<AnimatePresence initial={false}>
				{queued > 0 ? (
					<WorkGroup key="queued">
						<Tooltip
							disabled={props.disabled}
							content={translate(
								"Cancel the planned batches of this recipe. Anything already cooking keeps going.",
							)}
						>
							<LinkButton
								data-action="clear production queue"
								className={workButtonClassName}
								disabled={controller.clearDisabled}
								cursorIntent={controller.pending ? "wait" : undefined}
								onClick={controller.clearFn}
								data-ui="ItemLineClear"
							>
								<span className="text-xl font-semibold tabular-nums">
									x{queued}
								</span>
								<ListX className="size-8" />
							</LinkButton>
						</Tooltip>
					</WorkGroup>
				) : null}
				{waitingMaterials ? (
					<WorkGroup key="waiting-materials">
						<Tooltip
							disabled={props.disabled}
							content={translate(
								"Still missing a few ingredients. Bring them over to get things moving.",
							)}
						>
							<span
								className={workButtonClassName}
								data-ui="ItemLineWaitingMaterials"
							>
								<PackageSearch className="size-8" />
							</span>
						</Tooltip>
					</WorkGroup>
				) : null}
				{!active ? (
					<WorkGroup key="duration">
						<span
							className="inline-flex h-14 shrink-0 items-center gap-3 px-3 text-xl text-muted tabular-nums"
							data-ui="ItemLineDuration"
						>
							<Clock className="size-8 shrink-0" />
							{translate(formatDurationFn(runtimeMs))}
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
								className="flex h-14 items-center gap-3 pl-3 text-xl text-muted tabular-nums transition-colors duration-300 data-[ui-running=true]:text-accent"
								{...readDataUiFn({
									dataUi: "ItemLineActiveCount",
									state: {
										running,
									},
								})}
							>
								<Clock className="size-8 shrink-0" />
								<ItemLineCountdown jobId={props.jobId} />
							</span>
						</Tooltip>
						<Tooltip
							disabled={props.disabled}
							content={translate(
								"Stop this batch and throw it away. Materials already used are lost.",
							)}
						>
							<LinkButton
								data-action="abort production"
								className={workButtonClassName}
								disabled={controller.cancelJobDisabled}
								cursorIntent={controller.pending ? "wait" : undefined}
								onClick={controller.cancelJobFn}
								data-ui="ItemLineAbort"
							>
								<Trash2 className="size-8" />
							</LinkButton>
						</Tooltip>
					</WorkGroup>
				) : null}
			</AnimatePresence>
		</div>
	);
};
