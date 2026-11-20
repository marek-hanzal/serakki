import { useCallback, type PropsWithChildren } from "react";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { useStudioFormPanelsController } from "~studio/studio-control/ui/useStudioFormPanelsController";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Each depth owns one stable native target; portals never register render callbacks or draft data. */
const PanelSlot = ({
	depth,
	active,
	visible,
	kind,
	setTargetFn,
}: {
	readonly depth: number;
	readonly active: boolean;
	readonly visible: boolean;
	readonly kind: StudioFormPanelsContext.Slot["kind"];
	readonly setTargetFn: useStudioFormPanelsController.Output["setTargetFn"];
}) => {
	const attachFn = useCallback(
		(target: HTMLDivElement | null) => setTargetFn(depth, target),
		[
			depth,
			setTargetFn,
		],
	);
	return (
		<Scrollable
			axis={kind === "list" ? "none" : "vertical"}
			inert={!active}
			className="flex h-full w-1/2 shrink-0 flex-col overflow-x-hidden border-l border-line px-6 py-6 data-[ui-visible=false]:pointer-events-none data-[ui-visible=false]:opacity-0"
			{...readDataUiFn({
				dataUi: "StudioFormPanel",
				state: {
					depth,
					visible,
					active,
					kind,
				},
			})}
		>
			<div
				ref={attachFn}
				className="relative grid min-w-0 flex-1 data-[ui-kind=list]:min-h-0"
				data-ui="StudioFormPanelTarget"
				data-ui-kind={kind}
			/>
		</Scrollable>
	);
};

/**
 * One half-width root and as many adjacent nested panels as the current edit path needs, on one
 * flat rail with no depth limit. The newest two panes stay in view; breadcrumbs show the latest
 * four steps and ancestor navigation truncates the visit path without changing the draft.
 * Structural edits renew visit admission before indexed callbacks run. An exiting pane keeps its
 * physical width until fades and return scrolling settle.
 */
export const StudioFormPanels = ({
	children,
	title = "Line",
	rootList = true,
}: PropsWithChildren<{
	readonly title?: string;
	readonly rootList?: boolean;
}>) => {
	const { context, railRef, deepestDepth, retainedDepth, setTargetFn } =
		useStudioFormPanelsController({
			title,
		});
	const visibleDepth = Math.max(deepestDepth, retainedDepth);
	return (
		<StudioFormPanelsContext value={context}>
			<Scrollable
				axis={visibleDepth > 1 ? "horizontal" : "none"}
				ref={railRef}
				fade="none"
				className="flex h-full min-h-0 w-full flex-1 overflow-hidden"
				{...readDataUiFn({
					dataUi: "StudioFormPanels",
					state: {
						open: visibleDepth > 0,
						returning: visibleDepth > deepestDepth,
					},
				})}
			>
				<Scrollable
					axis={rootList ? "none" : "vertical"}
					className="relative z-10 flex h-full w-1/2 shrink-0 flex-col bg-[var(--ak-studio-background)] px-6 py-6 transition-transform duration-300 ease-out data-[ui-open=false]:translate-x-1/2"
					{...readDataUiFn({
						dataUi: "StudioFormRootPanel",
						state: {
							open: deepestDepth > 0,
						},
					})}
				>
					<div
						className="flex shrink-0 flex-col gap-3 data-[ui-list=true]:min-h-0 data-[ui-list=true]:flex-1"
						data-ui-list={rootList}
					>
						{children}
					</div>
				</Scrollable>
				{Array.from(
					{
						length: Math.max(1, visibleDepth),
					},
					(_, index) => {
						const depth = index + 1;
						const active = context.active.find((slot) => slot.depth === depth);
						const exiting = context.exiting.find((slot) => slot.depth === depth);
						return (
							<PanelSlot
								key={depth}
								depth={depth}
								active={active !== undefined}
								visible={active !== undefined || exiting !== undefined}
								kind={active?.kind ?? exiting?.kind ?? "entry"}
								setTargetFn={setTargetFn}
							/>
						);
					},
				)}
			</Scrollable>
		</StudioFormPanelsContext>
	);
};
