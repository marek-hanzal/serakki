import { ArrowLeft, ArrowRight, Check, List, Plus } from "lucide-react";
import type { ComponentPropsWithoutRef, PropsWithChildren, ReactNode, SyntheticEvent } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import "./studio-form-panels.css";
import { createPortal } from "react-dom";
import { StudioAddChoiceOptions } from "~/studio-control/ui/StudioAddChoiceOptions";
import { StudioCollectionActions } from "~/studio-control/ui/StudioCollectionActions";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { useStudioCollectionPanelController } from "~/studio-control/ui/useStudioCollectionPanelController";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

export namespace StudioCollectionPanel {
	export interface Content {
		readonly title: string;
		readonly entryTitle: string;
		readonly createLabel: string;
		readonly openLabel: string;
		readonly openAction: string;
		readonly backLabel: string;
		readonly backAction: string;
	}
}

interface StudioCollectionPanelProps extends useStudioCollectionPanelController.Props {
	readonly content: StudioCollectionPanel.Content;
	readonly selectionKey: number;
	readonly rowKeys: readonly number[];
	readonly addChoiceTitle: string;
	readonly error?: string;
	readonly onDuplicateFn?: (index: number) => void;
	readonly onRemoveFn?: (index: number) => void;
	readonly onMoveFn?: (from: number, to: number) => void;
	readonly removeDisabled: boolean;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly children: (index: number) => ReactNode;
}

const MotionScrollable = motion.create(Scrollable<"div">);

/** Exiting controls retain their visual snapshot, but cannot mutate a shifted draft index. */
const PresentControls = ({ children, ...props }: ComponentPropsWithoutRef<"fieldset">) => {
	const present = useIsPresent();
	const guardFn = (event: SyntheticEvent) => {
		if (present) return;
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<fieldset
			{...props}
			disabled={!present}
			inert={!present}
			data-ui-present={present}
			onClickCapture={guardFn}
			onPointerDownCapture={guardFn}
			onKeyDownCapture={guardFn}
			onInputCapture={guardFn}
			onChangeCapture={guardFn}
		>
			{children}
		</fieldset>
	);
};

/** Retired form content may fade, but its controls and portalled events cannot mutate the draft. */
const EntryFrame = ({ children }: PropsWithChildren) => {
	const present = useIsPresent();
	return (
		<motion.div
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
			className="col-start-1 row-start-1 min-w-0"
			{...readDataUiFn({
				dataUi: "StudioCollectionEntryFrame",
				state: {
					present,
				},
			})}
		>
			<PresentControls className="grid min-w-0 content-start gap-4 border-0 p-0">
				{children}
			</PresentControls>
		</motion.div>
	);
};

/** The root opens a collection; its list owns row actions and the adjacent Create/Edit pane. */
export const StudioCollectionPanel = ({
	content,
	selectionKey,
	rowKeys,
	addChoiceTitle,
	error,
	onDuplicateFn,
	onRemoveFn,
	onMoveFn,
	removeDisabled,
	renderItemContentFn = (_index, label) => <span className="min-w-0 flex-1">{label}</span>,
	children,
	...props
}: StudioCollectionPanelProps) => {
	const controller = useStudioCollectionPanelController(props);
	const { activeIndex, options, appendOptions } = props;
	const canCreate = appendOptions?.some((option) => !option.disabled) ?? false;
	return (
		<>
			<Button
				data-action={content.openAction}
				data-ui="StudioCollectionPanelOpen"
				className="w-full justify-start gap-3 border border-control-border px-3 text-left shadow-none"
				onClick={controller.openFn}
			>
				<List className="size-4 shrink-0 text-accent" />
				<span className="min-w-0 flex-1">{content.openLabel}</span>
				<span className="text-xs text-muted">{options.length}</span>
				<ArrowRight className="size-4 shrink-0 text-accent" />
			</Button>
			{error === undefined ? null : (
				<span className="mt-1.5 text-xs text-danger">{error}</span>
			)}
			{!controller.open || controller.target === null
				? null
				: createPortal(
						<motion.section
							initial={{
								opacity: 0,
							}}
							animate={{
								opacity: 1,
							}}
							transition={{
								duration: 0.3,
							}}
							className="flex h-full min-h-0 min-w-0 flex-col gap-4"
							data-ui="StudioCollectionPanel"
						>
							<div
								className="grid shrink-0 gap-4"
								data-ui="StudioCollectionPanelHeader"
							>
								<StudioFormSectionDivider
									title={content.title}
									icon={List}
									action={
										options.length === 0 ? undefined : (
											<LinkButton
												data-action="open collection add options"
												data-ui="StudioCollectionAdd"
												title={addChoiceTitle}
												className="flex h-7 items-center justify-center gap-2 whitespace-nowrap no-underline"
												disabled={!canCreate}
												onClick={controller.createFn}
											>
												<Plus className="size-5" />
												{content.createLabel}
											</LinkButton>
										)
									}
								/>
								<LinkButton
									data-action={content.backAction}
									className="inline-flex items-center justify-self-start gap-2 whitespace-nowrap"
									onClick={controller.closeFn}
								>
									<ArrowLeft className="size-4" />
									{content.backLabel}
								</LinkButton>
								{options.length === 0 ? null : (
									<SearchInput
										className={StudioInputClassName}
										placeholder={`Search ${content.title.toLowerCase()}…`}
										value={controller.query}
										onValueChangeFn={controller.setQueryFn}
									/>
								)}
							</div>
							<MotionScrollable
								layoutScroll
								className="relative min-h-0 flex-1"
								data-ui="StudioCollectionPanelList"
							>
								<div className="relative grid min-w-0 auto-rows-fr gap-2">
									<AnimatePresence
										initial={false}
										mode="popLayout"
									>
										{controller.matchingOptions.map((option) => {
											const index = Number(option.id);
											return (
												<motion.div
													key={rowKeys[index]}
													layout="position"
													initial={{
														opacity: 0,
														y: 8,
													}}
													animate={{
														opacity: 1,
														y: 0,
													}}
													exit={{
														opacity: 0,
														y: -8,
													}}
													transition={{
														duration: 0.25,
													}}
													className="min-w-0"
												>
													<PresentControls
														className="grid h-full min-w-0 grid-rows-[minmax(0,1fr)_auto] rounded-lg border border-line p-0 data-[ui-selected=true]:border-accent data-[ui-selected=true]:bg-selection"
														{...readDataUiFn({
															dataUi: "StudioCollectionPanelOption",
															state: {
																index,
																selected: index === activeIndex,
															},
														})}
													>
														<Button
															data-action={`edit ${option.label.toLowerCase()}`}
															className="w-full min-w-0 items-start justify-start gap-3 p-3 text-left shadow-none"
															onClick={() => controller.editFn(index)}
														>
															{renderItemContentFn(
																index,
																option.label,
															)}
															{index === activeIndex ? (
																<Check className="mt-0.5 size-4 shrink-0 text-accent" />
															) : null}
														</Button>
														<div className="justify-self-end">
															<StudioCollectionActions
																index={index}
																count={options.length}
																onDuplicateFn={
																	onDuplicateFn === undefined
																		? undefined
																		: () => {
																				onDuplicateFn(
																					index,
																				);
																				controller.editFn(
																					index + 1,
																				);
																			}
																}
																onRemoveFn={
																	onRemoveFn === undefined
																		? undefined
																		: () => onRemoveFn(index)
																}
																onMoveFn={
																	onMoveFn === undefined
																		? undefined
																		: (direction) =>
																				onMoveFn(
																					index,
																					index +
																						direction,
																				)
																}
																removeAvailable={!removeDisabled}
															/>
														</div>
													</PresentControls>
												</motion.div>
											);
										})}
									</AnimatePresence>
								</div>
								{controller.matchingOptions.length !== 0 ? null : (
									<motion.div
										initial={{
											opacity: 0,
										}}
										animate={{
											opacity: 1,
										}}
										transition={{
											duration: 0.25,
										}}
									>
										<Status
											icon={List}
											iconTone="primary"
											variant="flat"
											title={
												options.length === 0
													? `No ${content.title.toLowerCase()} yet`
													: "No matches found"
											}
											description={
												options.length === 0
													? undefined
													: "Try a different search."
											}
											action={
												options.length === 0 ? (
													<LinkButton
														data-action="create collection entry"
														className="inline-flex items-center gap-2"
														disabled={!canCreate}
														onClick={controller.createFn}
													>
														<Plus className="size-4" />
														{content.createLabel}
													</LinkButton>
												) : undefined
											}
										/>
									</motion.div>
								)}
							</MotionScrollable>
						</motion.section>,
						controller.target,
					)}
			{!controller.childVisible || controller.childTarget === null
				? null
				: createPortal(
						<motion.section
							initial={{
								opacity: 0,
							}}
							animate={{
								opacity: 1,
							}}
							transition={{
								duration: 0.3,
							}}
							ref={controller.childRef}
							tabIndex={-1}
							onKeyDown={controller.onChoiceKeyDownFn}
							className="grid min-w-0 content-start gap-4"
							data-ui="StudioCollectionEntryPanel"
						>
							<AnimatePresence
								initial={false}
								onExitComplete={controller.completeExitFn}
							>
								{controller.childOpen &&
								(controller.creating || activeIndex !== undefined) ? (
									<EntryFrame
										key={
											controller.creating ? "create" : `edit-${selectionKey}`
										}
									>
										<StudioFormSectionDivider
											title={
												controller.creating
													? addChoiceTitle
													: content.entryTitle
											}
											icon={controller.creating ? Plus : List}
										/>
										<LinkButton
											data-action="return to collection list"
											className="inline-flex items-center justify-self-start gap-2 whitespace-nowrap"
											onClick={controller.backFn}
										>
											<ArrowLeft className="size-4" />
											Back to {content.title}
										</LinkButton>
										{controller.creating ? (
											<StudioAddChoiceOptions
												options={appendOptions ?? []}
												onChooseFn={controller.chooseFn}
											/>
										) : null}
										{!controller.creating && activeIndex !== undefined ? (
											<div key={selectionKey}>{children(activeIndex)}</div>
										) : null}
									</EntryFrame>
								) : null}
							</AnimatePresence>
						</motion.section>,
						controller.childTarget,
					)}
		</>
	);
};
