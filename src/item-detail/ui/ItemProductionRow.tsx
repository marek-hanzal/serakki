import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { ReactNode } from "react";
import { Clock } from "lucide-react";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";

interface ItemProductionRowProps {
	readonly activateFn?: () => void;
	readonly disabled: boolean;
	readonly pending: boolean;
	readonly active: boolean;
	readonly line: LineSchema.Type;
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
	active,
	actions,
	leadingControl,
	inputs,
	backdrop,
	overlay,
	ruleDisabled = false,
}: ItemProductionRowProps) => {
	const { translate } = useGameTranslation();
	const { translateLineFn } = useGamePackTranslation();
	return (
		<article
			className="group/production-row relative isolate px-3 transition-colors duration-300 ease-out data-[ui-clickable=true]:cursor-pointer data-[ui-clickable=true]:hover:bg-surface-raised/35 data-[ui-rule-disabled=true]:cursor-not-allowed"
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
				className="relative isolate grid min-h-[17.6rem] grid-rows-[minmax(3.5rem,1fr)_auto_minmax(3.5rem,1fr)] py-3"
				inert={ruleDisabled}
			>
				{backdrop}
				<div className="flex items-center gap-3 self-start">
					{leadingControl}
					<h3 className="min-w-0 text-xl font-semibold transition-colors duration-300 ease-out group-hover/production-row:group-data-[ui-color-available=true]/production-row:text-accent">
						{translateLineFn(line.uid, "title", line.title)}
					</h3>
					<div className="ml-auto flex shrink-0 items-center gap-8">
						<span
							className="inline-flex shrink-0 items-center gap-2 text-xl text-muted tabular-nums transition-opacity duration-300 ease-in-out data-[ui-active=true]:opacity-0"
							{...readDataUiFn({
								dataUi: "ItemLineDuration",
								state: { active },
							})}
						>
							<Clock className="size-8 shrink-0" />
							{translate(formatDurationFn(line.runtimeMs))}
						</span>
						{actions}
					</div>
				</div>
				{line.description ? (
					<p className="absolute bottom-3 left-0 w-fit max-w-[70%] rounded-lg bg-surface/50 px-3 py-2 text-left whitespace-pre-wrap text-muted">
						{translateLineFn(line.uid, "description", line.description)}
					</p>
				) : null}
				{inputs}
			</div>
			{overlay}
		</article>
	);
};
