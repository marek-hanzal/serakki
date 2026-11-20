import { match, P } from "ts-pattern";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useStudioAddChoiceOptionsController } from "./useStudioAddChoiceOptionsController";

interface StudioAddChoiceOptionsProps extends useStudioAddChoiceOptionsController.Props {}

/** Choice rows shared by the Add modal and the nested form pane. */
export const StudioAddChoiceOptions = ({
	options,
	onChooseFn,
	focusShortcuts = false,
}: StudioAddChoiceOptionsProps) => {
	const { hostRef, virtualized, rows, height, measureOptionFn, keyDownFn } =
		useStudioAddChoiceOptionsController({
			options,
			onChooseFn,
			focusShortcuts,
		});
	return (
		<div
			className="grid content-start gap-2 data-[ui-virtual=true]:block data-[ui-virtual=true]:max-h-[min(30rem,60dvh)] data-[ui-virtual=true]:overflow-y-auto data-[ui-virtual=true]:overscroll-contain"
			{...readDataUiFn({
				dataUi: "StudioAddChoiceOptions",
				state: {
					virtual: virtualized,
				},
			})}
			ref={hostRef}
			tabIndex={focusShortcuts ? -1 : undefined}
			onKeyDown={keyDownFn}
		>
			<div
				className="relative w-full data-[ui-virtual=false]:contents"
				{...readDataUiFn({
					dataUi: "StudioAddChoiceRows",
					state: {
						virtual: virtualized,
					},
				})}
				style={
					virtualized
						? {
								height,
							}
						: undefined
				}
			>
				{(virtualized
					? rows
					: options.map((_, index) => ({
							index,
						}))
				).map((row) => {
					const index = row.index;
					const option = options[index];
					if (option === undefined) return null;
					return (
						<button
							key={option.id}
							type="button"
							{...readDataUiFn({
								dataUi: "StudioAddChoiceOption",
								state: {
									virtual: virtualized,
								},
							})}
							ref={virtualized ? measureOptionFn : undefined}
							data-index={index}
							style={match(row)
								.with(
									{
										start: P.select(P.number),
									},
									(start) => ({
										transform: `translateY(${start}px)`,
									}),
								)
								.otherwise(() => undefined)}
							data-ui-id={option.id}
							data-action={`choose ${option.label.toLowerCase()}`}
							disabled={option.disabled}
							onClick={() => onChooseFn(option)}
							className="flex min-h-18 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface/50 p-3 text-left text-foreground enabled:hover:border-accent/40 enabled:hover:bg-menu-hover disabled:cursor-not-allowed disabled:opacity-50 data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-0"
						>
							<span className="flex size-6 shrink-0 items-center justify-center text-accent">
								{option.icon}
							</span>
							<span className="grid min-w-0 flex-1 gap-1">
								<span className="text-sm font-semibold leading-5">
									{option.label}
								</span>
								<span className="text-xs leading-5 text-muted">
									{option.description}
								</span>
							</span>
							{index < 9 ? (
								<kbd className="grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-canvas/60 font-sans text-xs text-muted">
									{index + 1}
								</kbd>
							) : null}
						</button>
					);
				})}
			</div>
		</div>
	);
};
