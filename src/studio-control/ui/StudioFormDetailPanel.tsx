import { type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { StudioFormPanelScopeContext } from "~/studio-control/ui/StudioFormPanelScopeContext";
import { StudioFormPanelBreadcrumbs } from "~/studio-control/ui/StudioFormPanelBreadcrumbs";
import { StudioPanelControls } from "~/studio-control/ui/StudioPanelControls";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { useStudioFormDetailPanelController } from "~/studio-control/ui/useStudioFormDetailPanelController";

interface Props extends useStudioFormDetailPanelController.Props {
	readonly icon: LucideIcon;
	readonly fill?: boolean;
	readonly triggerFn: (openFn: () => boolean) => ReactNode;
	readonly children: (openFn: () => boolean) => ReactNode;
}

/** Composes an existing controlled form into the next half-pane without a collection step. */
export const StudioFormDetailPanel = ({
	title,
	selectionKey,
	initialOpen,
	icon,
	fill = false,
	triggerFn,
	children,
}: Props) => {
	const controller = useStudioFormDetailPanelController({
		title,
		selectionKey,
		initialOpen,
	});
	return (
		<>
			{triggerFn(controller.openFn)}
			{controller.visible && controller.target !== undefined
				? createPortal(
						<AnimatePresence onExitComplete={controller.completeFn}>
							{controller.scope === undefined ? null : (
								<motion.section
									key={selectionKey}
									initial={{
										opacity: 0,
									}}
									animate={{
										opacity: 1,
									}}
									exit={{
										opacity: 0,
									}}
									transition={{
										duration: 0.3,
									}}
									className="col-start-1 row-start-1 min-w-0 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0"
									data-ui-fill={fill}
									data-ui="StudioFormDetailPanel"
									data-ui-title={title}
								>
									<StudioPanelControls
										scope={controller.scope}
										className="grid min-w-0 content-start gap-4 border-0 p-0 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:grid-rows-[auto_minmax(0,1fr)]"
										data-ui-fill={fill}
									>
										<StudioFormPanelScopeContext value={controller.scope}>
											<StudioFormSectionDivider
												title={title}
												icon={icon}
												afterTitle={
													<StudioFormPanelBreadcrumbs
														scope={controller.scope}
													/>
												}
											/>
											{children(controller.openFn)}
										</StudioFormPanelScopeContext>
									</StudioPanelControls>
								</motion.section>
							)}
						</AnimatePresence>,
						controller.target,
					)
				: null}
		</>
	);
};
