import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { Info, ListX, Play } from "lucide-react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";

import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { useItemLineWorkController } from "~/item-detail/ui/useItemLineWorkController";
import { useItemLinesStatus } from "~/item-detail/ui/useItemLinesStatus";
import { useItemSimpleDefaultController } from "~/item-detail/ui/useItemSimpleDefaultController";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";

interface ItemDetailSimpleProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly ownerItemId?: IdSchema.Type;
	readonly stale: boolean;
}

const ItemSimplePendingCancel = ({
	clearFn,
	disabled,
	pending,
}: {
	readonly clearFn: () => void;
	readonly disabled: boolean;
	readonly pending: boolean;
}) => {
	const { translate } = useGameTranslation();

	const present = useIsPresent();
	return (
		<motion.div
			className="w-max"
			initial={{
				opacity: 0,
				x: 12,
				visibility: "hidden",
			}}
			animate={{
				opacity: 1,
				x: 0,
				visibility: "visible",
				transition: {
					duration: 0.2,
					delay: 0.4,
					visibility: {
						duration: 0,
						delay: 0.4,
					},
				},
			}}
			exit={{
				opacity: 0,
				x: 12,
				visibility: "hidden",
				transition: {
					duration: 0.2,
					delay: 0,
					visibility: {
						duration: 0,
						delay: 0.2,
					},
				},
			}}
			inert={!present}
		>
			<Tooltip
				disabled={disabled}
				content={translate(
					"Cancel the planned batches of this recipe. Anything already cooking keeps going.",
				)}
			>
				<LinkButton
					data-action="cancel queued production"
					className="flex min-h-8 items-center gap-1.5 text-sm text-foreground/65 decoration-foreground/50 hover:text-foreground disabled:hover:text-foreground/65"
					disabled={disabled || !present}
					cursorIntent={pending ? "wait" : undefined}
					onClick={clearFn}
					data-ui="ItemSimplePendingCancel"
				>
					<ListX className="size-4 shrink-0" />
					{translate("Cancel")}
				</LinkButton>
			</Tooltip>
		</motion.div>
	);
};

const ItemSimpleQueueCancel = ({
	ownerItemId,
	lineUid,
	disabled,
	hasPendingWork,
}: {
	readonly ownerItemId?: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly disabled: boolean;
	readonly hasPendingWork: boolean;
}) => {
	const key = `${ownerItemId}:${lineUid}`;
	const controller = useItemLineWorkController({
		ownerItemId,
		lineUid,
		disabled,
		defaultOnly: true,
	});
	return (
		<AnimatePresence>
			{hasPendingWork ? (
				<ItemSimplePendingCancel
					key={key}
					clearFn={controller.clearFn}
					disabled={controller.clearDisabled}
					pending={controller.pending}
				/>
			) : null}
		</AnimatePresence>
	);
};

/** Compact item facts and direct control of its effective Default recipe. */
export const ItemDetailSimple = ({
	detail,
	disabled,
	ownerItemId,
	stale,
}: ItemDetailSimpleProps) => {
	const { translateLineFn, translateHintFn } = useGamePackTranslation();
	const line = detail.defaultLine;
	const lineDisabled = disabled || stale || detail.defaultLineDisabled;
	const controller = useItemSimpleDefaultController({
		ownerItemId,
		lineUid: line?.uid,
		disabled: lineDisabled || line === undefined,
		ready: detail.defaultLinePlayReady,
	});
	const statuses = useItemLinesStatus(ownerItemId);
	const hasPendingWork = statuses.some(
		(status) => status.lineUid === line?.uid && status.queued > 0,
	);
	const actionDisabled =
		lineDisabled || line === undefined || !detail.defaultLinePlayReady || controller.pending;
	// Material-supply tint includes in-flight autofill; it never admits a start.
	const visualReady =
		(detail.defaultLinePlayReady || detail.defaultLineAutofillCovered) && !lineDisabled;
	const hasVisibleInputs =
		line?.ui === "default" &&
		line.input.some(
			(input) =>
				input.type === "materials" ||
				(input.type === "units" && input.query.distance !== "self"),
		);
	const cancel =
		line === undefined ? null : (
			<ItemSimpleQueueCancel
				ownerItemId={ownerItemId}
				lineUid={line.uid}
				disabled={lineDisabled}
				hasPendingWork={hasPendingWork}
			/>
		);
	return (
		<div
			className="grid min-h-full items-center"
			data-ui="ItemDetailSimple"
		>
			<ItemInfo
				detail={detail}
				stale={stale}
			>
				{stale || line === undefined ? null : (
					<div
						className="grid gap-4"
						data-ui="ItemSimpleDefaultLine"
					>
						<div
							className="relative pb-9 data-[ui-has-visible-inputs=false]:mx-auto data-[ui-has-visible-inputs=false]:w-3/4 data-[ui-has-visible-inputs=false]:max-w-sm data-[ui-rule-disabled=true]:cursor-not-allowed"
							{...readDataUiFn({
								dataUi: "ItemSimpleDefaultControlGroup",
								state: {
									hasVisibleInputs: Boolean(hasVisibleInputs),
									ruleDisabled: detail.defaultLineDisabled,
									cursor: detail.defaultLineDisabled ? "not-allowed" : undefined,
								},
							})}
						>
							<div inert={detail.defaultLineDisabled}>
								{hasVisibleInputs ? (
									<div
										className="grid min-h-20 grid-cols-2 items-center gap-4 rounded-2xl bg-selection/75 px-2 py-3 backdrop-blur-md"
										data-ui="ItemSimpleDefaultControls"
									>
										<ItemLineInputs
											ownerItemId={ownerItemId}
											line={line}
											compact
											disabled={lineDisabled}
											ruleDisabled={detail.defaultLineDisabled}
										/>
										<LinkButton
											data-action={`start production ${line.title}`}
											className="flex min-h-16 w-fit max-w-full min-w-0 items-center justify-self-end gap-2 px-2 py-1 text-left text-lg leading-tight font-semibold disabled:hover:text-muted data-[ui-visual-ready=true]:disabled:text-accent data-[ui-visual-ready=true]:disabled:hover:text-accent"
											disabled={actionDisabled}
											cursorIntent={controller.pending ? "wait" : undefined}
											onClick={controller.startFn}
											{...readDataUiFn({
												dataUi: "ItemSimpleDefaultAction",
												state: {
													visualReady,
												},
											})}
										>
											<Play className="size-5 shrink-0 fill-current" />
											<span>
												{translateLineFn(line.uid, "title", line.title)}
											</span>
										</LinkButton>
									</div>
								) : (
									<PrimaryButton
										data-action={`start production ${line.title}`}
										className="flex min-h-14 w-full gap-2 px-4 py-2 text-xl leading-tight data-[ui-visual-ready=true]:disabled:opacity-100"
										disabled={actionDisabled}
										cursorIntent={controller.pending ? "wait" : undefined}
										onClick={controller.startFn}
										{...readDataUiFn({
											dataUi: "ItemSimpleDefaultAction",
											state: {
												visualReady,
											},
										})}
									>
										<Play className="size-6 shrink-0 fill-current" />
										<span className="min-w-0 text-center whitespace-normal">
											{translateLineFn(line.uid, "title", line.title)}
										</span>
									</PrimaryButton>
								)}
								<div className="absolute right-3 bottom-0">{cancel}</div>
							</div>
						</div>
						{detail.defaultLineDisabled &&
						detail.defaultLineBlockingHint !== undefined ? (
							<p
								className="flex items-center gap-3 rounded-xl bg-surface/90 px-4 py-3 text-base leading-relaxed font-semibold text-accent"
								data-ui="ItemSimpleDefaultBlockingHint"
							>
								<Info className="size-6 shrink-0" />
								<span className="whitespace-pre-wrap">
									{translateHintFn(line.uid, detail.defaultLineBlockingHint)}
								</span>
							</p>
						) : null}
					</div>
				)}
			</ItemInfo>
		</div>
	);
};
