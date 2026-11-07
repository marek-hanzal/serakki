import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";

interface ItemProductionRowProps {
	readonly activateFn?: () => void;
	readonly disabled: boolean;
	readonly pending: boolean;
	readonly line: Pick<
		ProductionLineSchema.Type,
		"uid" | "title" | "description" | "artwork" | "ui"
	>;
	readonly colorAvailable: boolean;
	readonly actions: ReactNode;
	readonly leadingControl?: ReactNode;
	readonly inputs: ReactNode;
	readonly backdrop?: ReactNode;
	readonly overlay?: ReactNode;
	readonly ruleDisabled?: boolean;
}

/** Shared production presentation; callers retain exact job/request identity and controls. */
export const ItemProductionRow = ({
	line,
	colorAvailable,
	activateFn,
	disabled,
	pending,
	actions,
	leadingControl,
	inputs,
	backdrop,
	overlay,
	ruleDisabled = false,
}: ItemProductionRowProps) => {
	const { translateLineFn } = useGamePackTranslation();
	return (
		<article
			className="group/production-row relative isolate px-3 py-2 transition-colors duration-300 ease-out before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[image:var(--ak-item-detail-line-hover-glow)] before:opacity-0 before:transition-opacity before:duration-300 before:ease-out before:content-[''] data-[ui-clickable=true]:cursor-pointer data-[ui-clickable=true]:hover:bg-surface-raised/70 data-[ui-clickable=true]:hover:before:opacity-100 data-[ui-color-available=false]:before:bg-[image:var(--ak-item-detail-line-hover-muted-glow)] data-[ui-rule-disabled=true]:cursor-not-allowed"
			{...readDataUiFn({
				dataUi: "ItemProductionRow",
				state: {
					clickable: activateFn !== undefined && !disabled && !ruleDisabled,
					cursor:
						activateFn === undefined && !ruleDisabled
							? undefined
							: readControlCursorSemanticFn({
									disabled: disabled || ruleDisabled,
									intent: pending && !ruleDisabled ? "wait" : undefined,
								}),
					colorAvailable,
					ruleDisabled,
					simple: line.ui === "simple",
					hasArtwork: line.artwork !== undefined,
					descriptionCentered: line.ui === "simple" && line.artwork === undefined,
				},
			})}
			onClick={(event) => {
				if (disabled || ruleDisabled) return;
				if (event.defaultPrevented || !(event.target instanceof Element)) return;
				// Nested controls own their clicks, including disabled buttons and their artwork.
				if (event.target.closest("button, a, input, select, textarea, [contenteditable]"))
					return;
				activateFn?.();
			}}
			data-line-uid={line.uid}
		>
			<div
				className="relative isolate grid min-h-[var(--ak-item-detail-line-min-height)] grid-rows-[auto_minmax(min-content,1fr)_auto] items-center gap-y-4 py-1 group-data-[ui-simple=true]/production-row:grid-rows-[minmax(min-content,1fr)_auto_minmax(0,1fr)] group-data-[ui-simple=true]/production-row:gap-y-0"
				inert={ruleDisabled}
			>
				{line.ui === "simple" ? backdrop : null}
				<div className="flex items-center gap-3 self-start">
					{leadingControl}
					<h3 className="min-w-0 text-xl font-semibold transition-colors duration-300 ease-out group-hover/production-row:group-data-[ui-color-available=true]/production-row:text-accent">
						{translateLineFn(line.uid, "title", line.title)}
					</h3>
					<div className="ml-auto shrink-0">{actions}</div>
				</div>
				{line.ui === "default" ? (
					<div
						className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-6 px-5 group-data-[ui-has-artwork=true]/production-row:grid-cols-[minmax(0,1fr)_auto]"
						data-ui="ItemProductionRecipe"
					>
						<div className="min-w-0">{inputs}</div>
						{backdrop === undefined || backdrop === null ? null : (
							<div
								className="relative isolate mr-3 size-[var(--ak-item-detail-line-input-size)]"
								data-ui="ItemProductionOutput"
							>
								{backdrop}
							</div>
						)}
					</div>
				) : (
					inputs
				)}
				{line.description ? (
					<p className="row-start-3 w-fit max-w-[70%] self-end rounded-lg bg-surface/50 px-3 py-1 text-left text-base whitespace-pre-wrap text-muted group-data-[ui-has-artwork=true]/production-row:max-w-[60%] group-data-[ui-simple=true]/production-row:row-start-2 group-data-[ui-simple=true]/production-row:self-center group-data-[ui-description-centered=true]/production-row:max-w-full group-data-[ui-description-centered=true]/production-row:justify-self-center group-data-[ui-description-centered=true]/production-row:text-center">
						{translateLineFn(line.uid, "description", line.description)}
					</p>
				) : null}
			</div>
			{overlay}
		</article>
	);
};
