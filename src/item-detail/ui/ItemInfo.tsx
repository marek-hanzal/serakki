import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemClockProgress } from "~/item-detail/ui/ItemClockProgress";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { GameMarkdown } from "~/game-presentation/ui/GameMarkdown";
import { Scrollable } from "~/ui/ui/Scrollable";
import { match, P } from "ts-pattern";

interface ItemInfoProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly stale: boolean;
	readonly layout?: "default" | "simple";
	readonly requirements?: ReactNode;
	readonly descriptionFooter?: ReactNode;
	readonly children?: ReactNode;
}

const ItemInfoProgress = ({
	dataUi,
	fraction,
	value,
}: {
	readonly dataUi: "ItemLifetimeProgress" | "ItemJobProgress";
	readonly fraction: number;
	readonly value: string;
}) => {
	const filledPercent = Math.max(0, Math.min(1, fraction)) * 100;
	return (
		<div
			className="relative h-5 w-full overflow-hidden rounded-full bg-selection/75 backdrop-blur-md"
			data-ui={dataUi}
		>
			<div
				className="absolute inset-y-0 left-0 rounded-full bg-accent/75 transition-[width] duration-300 ease-out"
				data-ui={`${dataUi}Fill`}
				style={{
					width: `${filledPercent}%`,
				}}
			/>
			<span className="absolute inset-0 grid place-items-center text-xs font-semibold tabular-nums text-foreground">
				{value}
			</span>
			<span
				className="absolute inset-0 grid place-items-center text-xs font-semibold tabular-nums text-surface transition-[clip-path] duration-300 ease-out"
				style={{
					clipPath: `inset(0 ${100 - filledPercent}% 0 0)`,
				}}
			>
				{value}
			</span>
		</div>
	);
};

/** The player's basic item facts, without authoring controls or resource identifiers. */
export const ItemInfo = ({
	detail,
	stale,
	layout = detail.ui === "production" ? "default" : "simple",
	requirements,
	descriptionFooter,
	children,
}: ItemInfoProps) => {
	const { translate } = useGameTranslation();
	const { translateItemFn, translateCounterFn } = useGamePackTranslation();

	const lifetimeProgress =
		detail.lifetime === undefined ||
		detail.lifetime.remainingMs >= detail.lifetime.totalMs ? null : (
			<ItemInfoProgress
				dataUi="ItemLifetimeProgress"
				fraction={detail.lifetime.remainingMs / detail.lifetime.totalMs}
				value={formatDurationFn(detail.lifetime.remainingMs, "countdown")}
			/>
		);
	const jobProgress = match(detail)
		.with(
			{
				ui: P.union("production", "simple-production"),
				activeJob: P.select(P.not(undefined)),
			},
			(activeJob) =>
				activeJob.durationMs <= 0 ? null : (
					<ItemInfoProgress
						dataUi="ItemJobProgress"
						fraction={1 - activeJob.remainingMs / activeJob.durationMs}
						value={`${formatDurationFn(activeJob.durationMs - activeJob.remainingMs, "countdown")} / ${formatDurationFn(activeJob.durationMs)}`}
					/>
				),
		)
		.otherwise(() => null);
	const simple = layout === "simple";
	const artworkProgress =
		[
			{
				key: "job",
				content: jobProgress,
			},
			{
				key: "lifetime",
				content: lifetimeProgress,
			},
		].find(({ content }) => content !== null) ?? null;
	return (
		<section
			className="group/item-info flex items-center justify-center p-6 data-[ui-interface=default]:p-5 data-[ui-interface=default]:h-[calc(var(--ak-item-detail-intro-height)+2.5rem)] data-[ui-interface=default]:shrink-0 data-[ui-interface=default]:transition-none group-data-[ui-measured=true]/item-detail-layout:data-[ui-interface=default]:transition-[height] data-[ui-interface=default]:duration-300 data-[ui-interface=default]:ease-in-out"
			{...readDataUiFn({
				dataUi: "ItemInfo",
				state: {
					interface: layout,
				},
			})}
		>
			<div className="grid w-full max-w-5xl grid-cols-2 items-center gap-12 group-data-[ui-interface=simple]/item-info:@container group-data-[ui-interface=default]/item-info:max-w-[var(--ak-item-detail-info-width)]">
				<div
					className="group relative isolate aspect-square w-full max-w-md justify-self-center group-data-[ui-interface=default]/item-info:w-[var(--ak-item-detail-artwork-size)] group-data-[ui-interface=default]/item-info:max-w-none group-data-[ui-interface=default]/item-info:transition-none group-data-[ui-measured=true]/item-detail-layout:group-data-[ui-interface=default]/item-info:transition-[width] group-data-[ui-interface=default]/item-info:duration-300 group-data-[ui-interface=default]/item-info:ease-in-out"
					data-ui="ItemInfoArtwork"
				>
					<ItemDetailArtwork
						className="size-full translate-y-3"
						itemUid={detail.itemUid}
						material={detail.artworkMaterial}
					/>
					{!stale && detail.interval !== undefined ? (
						<ItemClockProgress
							className="absolute top-8 left-8 z-30 size-12"
							remainingMs={detail.interval.remainingMs}
							durationMs={detail.interval.durationMs}
						/>
					) : null}
					{!stale && simple ? (
						<AnimatePresence
							initial={false}
							mode="wait"
						>
							{artworkProgress !== null ? (
								<motion.div
									key={artworkProgress.key}
									className="pointer-events-none absolute inset-x-7 bottom-2 z-30"
									initial={{
										opacity: 0,
										y: 6,
									}}
									animate={{
										opacity: 1,
										y: 0,
									}}
									exit={{
										opacity: 0,
										y: -6,
									}}
									transition={{
										duration: 0.18,
									}}
								>
									{artworkProgress.content}
								</motion.div>
							) : null}
						</AnimatePresence>
					) : null}
				</div>
				<div
					className="grid min-w-0 gap-8 data-[ui-simple=true]:flex data-[ui-simple=true]:max-h-[min(28rem,calc((100cqw-3rem)/2))] data-[ui-simple=true]:w-[115%] data-[ui-simple=true]:flex-col data-[ui-simple=true]:justify-self-center data-[ui-simple=true]:data-[ui-has-requirements=true]:w-full data-[ui-has-requirements=true]:gap-3 group-data-[ui-interface=default]/item-info:flex group-data-[ui-interface=default]/item-info:max-h-[var(--ak-item-detail-artwork-size)] group-data-[ui-interface=default]/item-info:transition-[max-height] group-data-[ui-interface=default]/item-info:duration-300 group-data-[ui-interface=default]/item-info:ease-in-out group-data-[ui-interface=default]/item-info:flex-col group-data-[ui-interface=default]/item-info:gap-5"
					{...readDataUiFn({
						dataUi: "ItemInfoContent",
						state: {
							simple,
							hasRequirements: requirements !== undefined && requirements !== null,
						},
					})}
				>
					<h2 className="text-3xl font-semibold leading-tight group-data-[ui-interface=simple]/item-info:shrink-0 group-data-[ui-interface=default]/item-info:shrink-0">
						{translateItemFn(detail.itemUid, "title", detail.title)}
						{stale ? translate(" · Gone") : null}
					</h2>
					{(detail.counters?.length ?? 0) === 0 ? null : (
						<dl
							className="grid shrink-0 gap-1.5"
							data-ui="ItemCounters"
						>
							{detail.counters?.map((counter) => (
								<div
									key={counter.uid}
									className="flex min-w-0 items-baseline justify-between gap-4"
								>
									<dt className="min-w-0 truncate text-sm text-muted">
										{translateCounterFn(
											detail.itemUid,
											counter.uid,
											counter.title,
										)}
									</dt>
									<dd className="shrink-0 text-sm tabular-nums text-muted">
										{counter.min === undefined ? null : (
											<span>{counter.min} ≤ </span>
										)}
										<strong className="text-base font-semibold text-foreground">
											{counter.value}
										</strong>
										{counter.max === undefined ? null : (
											<span> ≤ {counter.max}</span>
										)}
									</dd>
								</div>
							))}
						</dl>
					)}
					{requirements === undefined || requirements === null ? null : (
						<div
							className="shrink-0 empty:hidden"
							data-ui="ItemInfoRequirements"
						>
							{requirements}
						</div>
					)}
					{detail.description || descriptionFooter ? (
						<Scrollable
							className="max-h-80 pr-3 group-data-[ui-interface=simple]/item-info:max-h-none group-data-[ui-interface=default]/item-info:min-h-0 group-data-[ui-interface=default]/item-info:max-h-none"
							data-ui="ItemInfoDescription"
						>
							{detail.description ? (
								<GameMarkdown className="min-w-0 break-words text-base leading-relaxed text-foreground">
									{translateItemFn(
										detail.itemUid,
										"description",
										detail.description,
									)}
								</GameMarkdown>
							) : null}
							{descriptionFooter}
						</Scrollable>
					) : null}

					{!simple && !stale && lifetimeProgress !== null ? (
						<div className="grid gap-3">{lifetimeProgress}</div>
					) : null}
					{children}
				</div>
			</div>
		</section>
	);
};
