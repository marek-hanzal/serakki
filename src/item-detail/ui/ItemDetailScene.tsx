import { Scrollable } from "~/ui/ui/Scrollable";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ItemDetailDefault } from "~/item-detail/ui/ItemDetailDefault";
import { ItemDetailSimple } from "~/item-detail/ui/ItemDetailSimple";
import { ItemDetailReaction } from "~/item-detail/ui/ItemDetailReaction";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";
import { useItemDetailContentController } from "~/item-detail/ui/useItemDetailContentController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match } from "ts-pattern";
import { useMemo, useRef, type RefObject } from "react";
import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { ItemDetailArtworkProvider } from "~/item-detail/ui/ItemDetailArtworkProvider";

interface ItemDetailSceneProps extends useItemDetailSceneController.Props {
	readonly disabled: boolean;
	readonly generation: number;
}

/** Retained content cannot issue commands for a superseded engine target. */
const ItemDetailContent = ({
	detail,
	target,
	stale,
	disabled,
	generation,
	presentedTargetRef,
}: useItemDetailPresentation.Props & {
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
			origin: {
				kind: "detail" as const,
				watchId: target.watchId,
			},
		}),
		[
			controller.canSubmitFn,
			target.watchId,
		],
	);
	const content = match(detail)
		.with(
			{
				ui: "detail",
			},
			(detail) => (
				<div
					className="grid min-h-full items-center"
					data-ui="ItemDetailInformation"
				>
					<ItemInfo
						detail={detail}
						stale={stale}
						layout="simple"
					/>
				</div>
			),
		)
		.with(
			{
				ui: "reaction",
			},
			(detail) => (
				<ItemDetailReaction
					detail={detail}
					stale={stale}
				/>
			),
		)
		.with(
			{
				ui: "production",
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
				ui: "simple-production",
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
		<div
			ref={controller.contentRef}
			className="min-w-0 [grid-area:1/1] data-[ui-stale=true]:opacity-45"
			inert={controller.disabled}
			{...readDataUiFn({
				dataUi: "ItemDetailContent",
				state: {
					stale,
				},
			})}
		>
			<ItemDetailIntentContext.Provider value={intent}>
				<ItemDetailProjectionContext value={detail?.projection}>
					{content}
				</ItemDetailProjectionContext>
			</ItemDetailIntentContext.Provider>
		</div>
	);
};

/** One live panel retains native scroll; React owns snapshots across complete Item replacements. */
export const ItemDetailScene = ({ disabled, target, generation }: ItemDetailSceneProps) => {
	// The visible Detail retains this history across its keyed content transitions.
	const presentedTargetRef = useRef<string | undefined>(undefined);
	const controller = useItemDetailSceneController({
		target,
	});
	const presentation = useItemDetailPresentation({
		disabled,
		target,
		detail: controller.detail,
		stale: controller.stale,
	});

	return (
		<ItemDetailArtworkProvider>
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
					<ItemDetailContent
						key={presentation.key}
						presentedTargetRef={presentedTargetRef}
						generation={generation}
						target={presentation.target}
						detail={presentation.detail}
						stale={presentation.stale}
						disabled={disabled || presentation.pending}
					/>
				</Scrollable>
			</div>
		</ItemDetailArtworkProvider>
	);
};
