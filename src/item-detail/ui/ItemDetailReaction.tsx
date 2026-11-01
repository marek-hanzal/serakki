import { match } from "ts-pattern";
import { Effect } from "effect";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { readItemReactionsFx } from "~/item-detail-read/fx/readItemReactionsFx";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { GameMarkdown } from "~/game-presentation/ui/GameMarkdown";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { readLineBlockingHintFn } from "~/item-detail-read/fn/readLineBlockingHintFn";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** A requirement reference always opens authored presentation, independently of its trigger. */
const ReactionItemReference = ({ itemUid }: { readonly itemUid: string }) => {
	const game = useGameEngine();
	const { translateItemFn } = useGamePackTranslation();
	const { openItemDefinitionDetailFx } = useItemDetailControl();
	const item = game.config.itemById.get(itemUid);
	return (
		<button
			type="button"
			data-action={`open item ${itemUid}`}
			className="font-semibold text-accent hover:underline"
			onClick={(event) =>
				RendererRuntime.runSync(
					openItemDefinitionDetailFx({
						itemUid,
						origin: event.currentTarget,
					}).pipe(Effect.asVoid),
				)
			}
		>
			{item === undefined ? itemUid : translateItemFn(itemUid, "title", item.title)}
		</button>
	);
};

/** Passive world-input facts: Reaction material never enters Production buffers or delivery controls. */
const ReactionInputs = ({
	candidate,
	itemUid,
}: {
	readonly candidate: readItemReactionsFx.Candidate;
	readonly itemUid: string;
}) => {
	const game = useGameEngine();
	const { translate } = useGameTranslation();
	const { translateCounterFn } = useGamePackTranslation();
	return (
		<ul
			className="grid gap-2 text-sm text-muted"
			data-ui="ItemReactionInputs"
		>
			{candidate.line.input.map((input, index) => {
				const resolution = candidate.requirements?.input[index]?.resolution;
				const content = match(input)
					.with(
						{
							type: "materials",
						},
						(input) => {
							const definitions = selectItemsFn({
								items: [
									...game.config.itemById.values(),
								],
								selector: input.query.selector,
							});
							return (
								<>
									<span>
										{translate(
											input.mode === "consume" ? "Consume" : "Reserve",
										)}{" "}
									</span>
									<strong>
										{input.quantity.min}
										{input.quantity.max === input.quantity.min
											? ""
											: `–${input.quantity.max ?? "∞"}`}
									</strong>
									{" · "}
									{match(input.query.selector)
										.with(
											{
												type: "group",
											},
											(selector) => (
												<span>
													{translate("Group")}: {selector.group} ·{" "}
												</span>
											),
										)
										.otherwise(() => null)}
									{definitions.map((item, i) => (
										<span key={item.uid}>
											{i === 0 ? null : ", "}
											<ReactionItemReference itemUid={item.uid} />
										</span>
									))}
									<span>
										{" "}
										· {translate("Distance")}:{" "}
										{translate(
											BoardDistancePresentation[input.query.distance].label,
										)}
									</span>
									{match(resolution)
										.with(
											{
												type: "materials",
											},
											(resolution) => (
												<span>
													{" "}
													· {translate("Selected")}:{" "}
													{resolution.storedQuantity}
												</span>
											),
										)
										.otherwise(() => null)}
								</>
							);
						},
					)
					.with(
						{
							type: "counter",
						},
						(input) => {
							const ownerItemUid = match(input.target)
								.with(
									{
										type: "self",
									},
									() => itemUid,
								)
								.with(
									{
										type: "query",
									},
									({ query }) => query.selector.itemUid,
								)
								.exhaustive();
							const counter = game.config.itemById
								.get(ownerItemUid)
								?.counters?.find(({ uid }) => uid === input.counterUid);
							return (
								<>
									<ReactionItemReference itemUid={ownerItemUid} />
									{" · "}
									<span>
										{counter === undefined
											? input.counterUid
											: translateCounterFn(
													ownerItemUid,
													counter.uid,
													counter.title,
												)}
										: −{input.cost}
									</span>
									{match(input.target)
										.with(
											{
												type: "query",
											},
											({ query }) => (
												<span>
													{" "}
													· {translate("Distance")}:{" "}
													{translate(
														BoardDistancePresentation[query.distance]
															.label,
													)}
												</span>
											),
										)
										.otherwise(() => null)}
									{match(resolution)
										.with(
											{
												type: "counter",
											},
											(resolution) => (
												<span>
													{" "}
													· {translate("Available")}:{" "}
													{resolution.available}
												</span>
											),
										)
										.otherwise(() => null)}
								</>
							);
						},
					)
					.exhaustive();
				return (
					<li
						key={index}
						className="data-[ui-ready=true]:text-success"
						{...readDataUiFn({
							dataUi: "ItemReactionInput",
							state: {
								ready: resolution?.ready,
							},
						})}
					>
						{content}
						{resolution === undefined ? null : (
							<span>
								{" "}
								·{" "}
								{translate(
									resolution.ready ? "Requirements met" : "Requirements missing",
								)}
							</span>
						)}
					</li>
				);
			})}
		</ul>
	);
};

const ReactionCandidate = ({
	candidate,
	itemUid,
}: {
	readonly candidate: readItemReactionsFx.Candidate;
	readonly itemUid: string;
}) => {
	const { translate } = useGameTranslation();
	const { translateLineFn, translateHintFn } = useGamePackTranslation();
	const hint =
		candidate.requirements === undefined
			? undefined
			: readLineBlockingHintFn({
					gate: candidate.requirements.availability,
					visible: true,
				});
	return (
		<div
			className="grid gap-2 rounded-lg border border-line bg-secondary p-4"
			data-ui="ItemReactionCandidate"
		>
			<div className="flex items-baseline justify-between gap-4">
				<h4 className="text-base font-semibold text-foreground">
					{translateLineFn(candidate.line.lineUid, "title", candidate.line.title)}
				</h4>
				<span className="text-xs text-muted">
					{translate("Selection weight")}: {candidate.line.weight}
				</span>
			</div>
			{candidate.line.description === undefined ? null : (
				<GameMarkdown>
					{translateLineFn(
						candidate.line.lineUid,
						"description",
						candidate.line.description,
					)}
				</GameMarkdown>
			)}
			<p className="text-sm text-muted">
				{translate("Requires")}: {candidate.enableTitle} · {translate("Prevented by")}:{" "}
				{candidate.disableTitle}
			</p>
			{hint === undefined ? null : (
				<p className="text-sm text-muted">
					{translateHintFn(itemUid, hint.ruleSetUid, hint.hint)}
				</p>
			)}
			<ReactionInputs
				candidate={candidate}
				itemUid={itemUid}
			/>
			{candidate.requirements === undefined ? null : (
				<p className="text-sm text-muted">
					{translate(
						candidate.requirements.plan === undefined
							? "Requirements missing"
							: "Requirements met",
					)}
				</p>
			)}
		</div>
	);
};

/** Reactions expose their canonical waiting window and requirements, without Production controls. */
export const ItemDetailReaction = ({
	detail,
	stale,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly stale: boolean;
}) => {
	const { translate } = useGameTranslation();
	const { translateHintFn } = useGamePackTranslation();
	return (
		<div
			className="grid min-h-full content-start"
			data-ui="ItemDetailReaction"
		>
			<ItemInfo
				detail={detail}
				stale={stale}
				layout="simple"
			/>
			{stale ? null : (
				<section
					className="mx-auto grid w-full max-w-5xl gap-4 px-6 pb-6"
					data-ui="ItemReactions"
				>
					<h3 className="text-xl font-semibold">{translate("Reactions")}</h3>
					{detail.reactions.length === 0 ? (
						<p className="text-muted">{translate("No Reactions configured.")}</p>
					) : null}
					{detail.reactions.map((reaction) => (
						<article
							key={reaction.uid}
							className="grid gap-3 rounded-xl border border-line p-4"
							data-ui="ItemReaction"
						>
							<div className="flex items-baseline justify-between gap-4">
								<h4 className="text-lg font-semibold">{reaction.title}</h4>
								<span className="text-sm text-muted">
									{translate(
										match(reaction.status)
											.with("armed", () => "Armed")
											.with(
												"waiting",
												() => "Waiting for requirements or output space",
											)
											.with(
												"fired",
												() =>
													"Completed · resets when the Condition becomes false",
											)
											.with("faulted", () => "Stopped after a Reaction cycle")
											.with("sleeping", () => "Sleeping")
											.with(undefined, () => "Reference")
											.exhaustive(),
									)}
								</span>
							</div>
							<p className="text-sm text-muted">
								{translate("Reacts when")}:{" "}
								<strong className="text-foreground">
									{reaction.conditionTitle}
								</strong>
								{reaction.observation === undefined ? null : (
									<>
										{" "}
										·{" "}
										{translate(
											reaction.observation.active
												? "Condition met"
												: "Condition not met",
										)}
									</>
								)}
							</p>
							{reaction.observation?.hint === undefined ? null : (
								<p className="text-sm text-muted">
									{translateHintFn(
										detail.itemUid,
										reaction.observation.ruleSetUid,
										reaction.observation.hint,
									)}
								</p>
							)}
							{reaction.candidates.map((candidate) => (
								<ReactionCandidate
									key={candidate.line.uid}
									candidate={candidate}
									itemUid={detail.itemUid}
								/>
							))}
						</article>
					))}
				</section>
			)}
		</div>
	);
};
