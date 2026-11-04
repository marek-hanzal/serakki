import type { PropsWithChildren } from "react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { useStudioFormPanelsController } from "~/studio-control/ui/useStudioFormPanelsController";
import { Scrollable } from "~/ui/ui/Scrollable";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Half-width panes retain independent scroll; only a third pane introduces horizontal travel. */
export const StudioFormPanels = ({ children }: PropsWithChildren) => {
	const { context, railRef, retainChild, setTargetFn, setChildTargetFn } =
		useStudioFormPanelsController();
	const open = context.activePanelId !== undefined;
	const alignedLeft = open || retainChild;
	return (
		<StudioFormPanelsContext value={context}>
			<Scrollable
				axis={context.childOpen || retainChild ? "horizontal" : "none"}
				ref={railRef}
				fade="none"
				className="flex h-full min-h-0 w-full flex-1 overflow-hidden"
				{...readDataUiFn({
					dataUi: "StudioFormPanels",
					state: {
						open,
					},
				})}
			>
				<Scrollable
					className="relative z-10 h-full w-1/2 shrink-0 bg-[var(--ak-studio-background)] px-6 py-6 transition-transform duration-300 ease-out data-[ui-open=false]:translate-x-1/2"
					{...readDataUiFn({
						dataUi: "StudioFormRootPanel",
						state: {
							open: alignedLeft,
						},
					})}
				>
					<div className="grid min-w-0 content-start gap-3">{children}</div>
				</Scrollable>
				{/* The stable slot preserves pane geometry while a retired control removes its content. */}
				<Scrollable
					axis="none"
					inert={!open}
					className="flex h-full w-1/2 shrink-0 flex-col overflow-hidden border-l border-line px-6 py-6 transition-opacity duration-300 data-[ui-open=false]:pointer-events-none data-[ui-open=false]:opacity-0"
					{...readDataUiFn({
						dataUi: "StudioFormNestedPanel",
						state: {
							open,
						},
					})}
				>
					<div
						ref={setTargetFn}
						className="flex min-h-0 flex-1 flex-col"
						data-ui="StudioFormPanelTarget"
					/>
				</Scrollable>
				<Scrollable
					hidden={!context.childOpen && !retainChild}
					inert={!context.childOpen}
					className="h-full w-1/2 shrink-0 border-l border-line px-6 py-6"
					data-ui="StudioFormChildPanel"
				>
					<div
						ref={setChildTargetFn}
						data-ui="StudioFormChildTarget"
					/>
				</Scrollable>
			</Scrollable>
		</StudioFormPanelsContext>
	);
};
