import { type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { StudioFormPanelScopeContext } from "~studio/studio-control/ui/StudioFormPanelScopeContext";
import { StudioFormPanelBreadcrumbs } from "~studio/studio-control/ui/StudioFormPanelBreadcrumbs";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { useStudioFormDetailPanelController } from "~studio/studio-control/ui/useStudioFormDetailPanelController";

interface Props extends useStudioFormDetailPanelController.Props {
	readonly icon: LucideIcon;
	readonly action?: ReactNode;
	readonly fill?: boolean;
	readonly showHeading?: boolean;
	readonly triggerFn: (openFn: () => boolean) => ReactNode;
	readonly children: (openFn: () => boolean) => ReactNode;
}

/** Composes an existing controlled form into the next half-pane without a collection step. */
export const StudioFormDetailPanel = ({
	title,
	selectionKey,
	initialOpen,
	focusAttempt,
	icon,
	action,
	fill = false,
	showHeading = true,
	triggerFn,
	children,
}: Props) => {
	const controller = useStudioFormDetailPanelController({
		title,
		selectionKey,
		initialOpen,
		focusAttempt,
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
										className="grid min-w-0 content-start gap-4 border-0 p-0 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:grid-rows-[minmax(0,1fr)] data-[ui-fill=true]:data-[ui-heading=true]:grid-rows-[auto_minmax(0,1fr)]"
										data-ui-fill={fill}
										data-ui-heading={showHeading}
									>
										<StudioFormPanelScopeContext value={controller.scope}>
											{showHeading ? (
												<StudioFormSectionDivider
													title={title}
													icon={icon}
													action={action}
													afterTitle={
														<StudioFormPanelBreadcrumbs
															scope={controller.scope}
														/>
													}
												/>
											) : null}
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
