// long-file: 516 lines; one collection panel: the open button, the list pane and the Create/Edit entry pane are portalled views of one controller visit and its row commands.
import { Button } from "~/primitive/ui/Button";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { List, Plus, type LucideIcon } from "lucide-react";
import { type PropsWithChildren, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import "./studio-form-panels.css";
import { createPortal } from "react-dom";
import { isMatching, P } from "ts-pattern";
import { StudioFormPanelBreadcrumbs } from "~studio/studio-control/ui/StudioFormPanelBreadcrumbs";
import { StudioFormPanelScopeContext } from "~studio/studio-control/ui/StudioFormPanelScopeContext";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioAddChoiceOptions } from "~studio/studio-control/ui/StudioAddChoiceOptions";
import { StudioCollectionActions } from "~studio/studio-control/ui/StudioCollectionActions";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { useStudioCollectionPanelController } from "~studio/studio-control/ui/useStudioCollectionPanelController";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

export namespace StudioCollectionPanel {
	export type Content = {
		readonly title: string;
		readonly entryTitle: string;
		readonly entryTitleFn?: (index: number) => string;
		readonly createLabel?: string;
		readonly icon?: LucideIcon;
		readonly initialOpen?: boolean;
		readonly initialOpenToList?: boolean;
	} & (
		| {
				readonly root: true;
				readonly inline?: false;
		  }
		| {
				readonly root?: false;
				readonly inline?: false;
				readonly openLabel: string;
				readonly openAction: string;
				readonly afterOpenButtonFn?: (openFn: () => boolean) => ReactNode;
		  }
		| {
				readonly inline: true;
				readonly root?: false;
		  }
	);
}

interface StudioCollectionPanelProps
	extends Omit<useStudioCollectionPanelController.Props, "listTitle" | "entryTitle"> {
	readonly content: StudioCollectionPanel.Content;
	readonly selectionKey: number | string;
	readonly rowKeys: readonly (number | string)[];
	readonly addChoiceTitle: string;
	readonly error?: string;
	readonly onRemoveFn?: (index: number) => void;
	readonly onMoveFn?: (from: number, to: number) => void;
	readonly removeDisabledFn?: (index: number) => boolean;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly renderRowsFn?: (
		editFn: (index: number) => void,
		canNavigateFn: () => boolean,
	) => ReactNode;
	readonly children: (index: number) => ReactNode;
}

const MotionScrollable = motion.create(Scrollable<"div">);

/** Retired form content may fade, but its controls and portalled events cannot mutate the draft. */
const EntryFrame = ({
	children,
	scope,
}: PropsWithChildren<{
	readonly scope: StudioFormPanelsContext.Slot | undefined;
}>) => {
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
			<StudioPanelControls
				scope={scope}
				className="grid min-w-0 content-start gap-4 border-0 p-0"
			>
				{children}
			</StudioPanelControls>
		</motion.div>
	);
};

/** One list presentation serves the centered root and every nested collection pane. */
const CollectionList = ({
	content,
	rowKeys,
	addChoiceTitle,
	onDuplicateFn,
	onRemoveFn,
	onMoveFn,
	removeDisabledFn,
	renderItemContentFn,
	renderRowsFn,
	controller,
	activeIndex,
	options,
	canCreate,
}: Pick<
	StudioCollectionPanelProps,
	| "content"
	| "rowKeys"
	| "addChoiceTitle"
	| "onDuplicateFn"
	| "onRemoveFn"
	| "onMoveFn"
	| "removeDisabledFn"
	| "renderItemContentFn"
	| "renderRowsFn"
> & {
	readonly controller: useStudioCollectionPanelController.Output;
	readonly activeIndex: number | undefined;
	readonly options: useStudioCollectionPanelController.Props["options"];
	readonly canCreate: boolean;
	readonly renderItemContentFn: (index: number, label: string) => ReactNode;
}) => {
	const Icon = content.icon ?? List;
	return (
		<AnimatePresence
			initial={content.root !== true}
			onExitComplete={controller.completeListExitFn}
		>
			{controller.open ? (
				<motion.section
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
					className="col-start-1 row-start-1 h-full min-h-0 min-w-0"
					data-ui="StudioCollectionPanel"
					data-ui-title={content.title}
				>
					<StudioPanelControls
						scope={controller.listScope}
						className="flex h-full min-h-0 min-w-0 flex-col gap-4 border-0 p-0"
					>
						<div
							className="grid shrink-0 gap-4"
							data-ui="StudioCollectionPanelHeader"
						>
							<FormSectionDivider
								title={content.title}
								icon={Icon}
								afterTitle={
									content.root === true ? undefined : (
										<StudioFormPanelBreadcrumbs scope={controller.listScope} />
									)
								}
								action={
									(options.length === 0 && renderRowsFn === undefined) ||
									content.createLabel === undefined ? undefined : (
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
							{options.length === 0 || renderRowsFn !== undefined ? null : (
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
							{renderRowsFn !== undefined ? (
								renderRowsFn(controller.editFn, controller.canNavigateFn)
							) : (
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
													<StudioPanelControls
														scope={controller.listScope}
														className="relative grid h-full min-w-0 grid-rows-[minmax(0,1fr)_auto] rounded-lg border border-line p-0 transition-colors hover:border-line-strong hover:bg-surface-raised active:bg-surface-raised data-[ui-selected=true]:border-accent data-[ui-selected=true]:bg-selection"
														{...readDataUiFn({
															dataUi: "StudioCollectionPanelOption",
															state: {
																index,
																selected: index === activeIndex,
															},
														})}
													>
														{/* The edit hit area spans the card; row actions stay above it. */}
														<Button
															data-action={`edit ${option.label.toLowerCase()}`}
															className="static w-full min-w-0 items-start justify-start gap-3 rounded-none border-0 bg-transparent p-3 text-left shadow-none hover:bg-transparent active:bg-transparent after:absolute after:inset-0 after:content-['']"
															onClick={() => controller.editFn(index)}
														>
															{renderItemContentFn(
																index,
																option.label,
															)}
														</Button>
														<div className="relative z-10 justify-self-end">
															<StudioCollectionActions
																index={index}
																count={options.length}
																onDuplicateFn={
																	onDuplicateFn === undefined
																		? undefined
																		: () => {
																				controller.duplicateFn(
																					index,
																				);
																			}
																}
																onRemoveFn={
																	onRemoveFn === undefined
																		? undefined
																		: () =>
																				controller.removeFn(
																					index,
																				)
																}
																onMoveFn={
																	onMoveFn === undefined
																		? undefined
																		: (direction) =>
																				controller.moveFn(
																					index,
																					direction,
																				)
																}
																removeAvailable={
																	removeDisabledFn?.(index) !==
																	true
																}
															/>
														</div>
													</StudioPanelControls>
												</motion.div>
											);
										})}
									</AnimatePresence>
								</div>
							)}
							{renderRowsFn !== undefined ||
							controller.matchingOptions.length !== 0 ? null : (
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
										icon={Icon}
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
											options.length === 0 &&
											content.createLabel !== undefined ? (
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
					</StudioPanelControls>
				</motion.section>
			) : null}
		</AnimatePresence>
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
	removeDisabledFn,
	renderItemContentFn = (_index, label) => <span className="min-w-0 flex-1">{label}</span>,
	renderRowsFn,
	children,
	...props
}: StudioCollectionPanelProps) => {
	const controller = useStudioCollectionPanelController({
		...props,
		selectionKey,
		listTitle: content.title,
		entryTitle: content.entryTitle,
		onDuplicateFn,
		onRemoveFn,
		onMoveFn,
		root: content.root === true,
		inline: content.inline === true,
		initialOpen: content.initialOpen,
		initialOpenToList: content.initialOpenToList,
	});
	const Icon = content.icon ?? List;
	const { activeIndex, options, appendOptions } = props;
	const entryTitle =
		activeIndex === undefined
			? content.entryTitle
			: (content.entryTitleFn?.(activeIndex) ?? content.entryTitle);
	const canCreate =
		props.onAddFn !== undefined || (appendOptions?.some((option) => !option.disabled) ?? false);
	const list = (
		<CollectionList
			content={content}
			rowKeys={rowKeys}
			addChoiceTitle={addChoiceTitle}
			onDuplicateFn={onDuplicateFn}
			onRemoveFn={onRemoveFn}
			onMoveFn={onMoveFn}
			removeDisabledFn={removeDisabledFn}
			renderItemContentFn={renderItemContentFn}
			renderRowsFn={renderRowsFn}
			controller={controller}
			activeIndex={activeIndex}
			options={options}
			canCreate={canCreate}
		/>
	);
	const renderListLocally = isMatching(
		P.union(
			{
				root: true,
			},
			{
				inline: true,
			},
		),
	)(content);

	return (
		<>
			{renderListLocally ? null : (
				<div className="flex min-w-0 items-center gap-3">
					<StudioPanelOpenButton
						data-action={content.openAction}
						label={content.openLabel}
						count={options.length}
						onOpenFn={controller.openFn}
					/>
					{content.afterOpenButtonFn?.(controller.openFn)}
				</div>
			)}
			{error === undefined ? null : (
				<span className="mt-1.5 text-xs text-danger">{error}</span>
			)}
			{renderListLocally ? list : null}
			{!renderListLocally && controller.listVisible && controller.target !== null
				? createPortal(list, controller.target)
				: null}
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
							className="col-start-1 row-start-1 grid min-w-0 content-start gap-4"
							data-ui="StudioCollectionEntryPanel"
							data-ui-title={content.entryTitle}
						>
							<AnimatePresence
								initial={false}
								onExitComplete={controller.completeExitFn}
							>
								{controller.childOpen &&
								(controller.creating || activeIndex !== undefined) ? (
									<EntryFrame
										scope={controller.childScope}
										key={
											controller.creating ? "create" : `edit-${selectionKey}`
										}
									>
										<StudioFormPanelScopeContext value={controller.childScope}>
											<FormSectionDivider
												title={
													controller.creating
														? addChoiceTitle
														: entryTitle
												}
												icon={controller.creating ? Plus : Icon}
												afterTitle={
													<StudioFormPanelBreadcrumbs
														scope={controller.childScope}
													/>
												}
											/>
											{controller.creating ? (
												<StudioAddChoiceOptions
													options={controller.choiceOptions}
													onChooseFn={controller.chooseFn}
												/>
											) : null}
											{!controller.creating && activeIndex !== undefined ? (
												<div key={selectionKey}>
													{children(activeIndex)}
												</div>
											) : null}
										</StudioFormPanelScopeContext>
									</EntryFrame>
								) : null}
							</AnimatePresence>
						</motion.section>,
						controller.childTarget,
					)}
		</>
	);
};
