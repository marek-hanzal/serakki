// long-file: 471 lines; one collection editor: the open button, the list pane and the Create/Edit entry pane are portalled views of one controller visit and its row commands.
import { Button } from "~/primitive/ui/Button";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { List, Plus, type LucideIcon } from "lucide-react";
import { type PropsWithChildren, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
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
import { useStudioCollectionSearch } from "~studio/studio-control/ui/useStudioCollectionSearch";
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

	/** Rows the caller renders itself, such as a tree; it owns their selection and row actions. */
	export interface Rows extends useStudioCollectionPanelController.Selection {
		readonly renderFn: (
			editFn: (index: number) => void,
			canNavigateFn: () => boolean,
		) => ReactNode;
	}
}

interface SharedProps
	extends Pick<
		useStudioCollectionPanelController.Props,
		"count" | "onEntrySelectFn" | "onAddFn" | "addOptions" | "focusRequest"
	> {
	readonly dataUi: string;
	readonly content: StudioCollectionPanel.Content;
	/** Names the Create entry pane and the list's create action; defaults to `Add to <title>`. */
	readonly addChoiceTitle?: string;
	readonly error?: string;
	readonly children: (index: number) => ReactNode;
}

/** The panel lists, searches and keys the rows and owns their selection and row actions. */
interface OwnedRowsProps
	extends SharedProps,
		Omit<
			useStudioCollectionPanelController.Props,
			| "listTitle"
			| "entryTitle"
			| "root"
			| "inline"
			| "initialOpen"
			| "initialOpenToList"
			| "selection"
		>,
		useStudioCollectionSearch.Props {
	readonly rows?: undefined;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
}

interface CallerRowsProps extends SharedProps {
	readonly rows: StudioCollectionPanel.Rows;
}

type StudioCollectionPanelProps = OwnedRowsProps | CallerRowsProps;

const renderLabelFn = (_index: number, label: string) => (
	<span className="min-w-0 flex-1">{label}</span>
);

const MotionScrollable = motion.create(Scrollable<"div">);

/** Each entry visit fades in; a retired visit leaves at once and its controls cannot mutate the draft. */
const EntryFrame = ({
	children,
	scope,
}: PropsWithChildren<{
	readonly scope: StudioFormPanelsContext.Slot | undefined;
}>) => (
	<motion.div
		initial={{
			opacity: 0,
		}}
		animate={{
			opacity: 1,
		}}
		transition={{
			duration: 0.3,
		}}
		className="col-start-1 row-start-1 min-w-0"
		data-ui="StudioCollectionEntryFrame"
	>
		<StudioPanelControls
			scope={scope}
			className="grid min-w-0 content-start gap-4 border-0 p-0"
		>
			{children}
		</StudioPanelControls>
	</motion.div>
);

/** One list presentation serves the centered root and every nested collection pane. */
const CollectionList = ({
	props,
	addChoiceTitle,
	controller,
	search,
}: {
	readonly props: StudioCollectionPanelProps;
	readonly addChoiceTitle: string;
	readonly controller: useStudioCollectionPanelController.Output;
	readonly search: useStudioCollectionSearch.Output;
}) => {
	const { content, count } = props;
	const { activeIndex, rowKeys, canCreate } = controller;
	const Icon = content.icon ?? List;
	return controller.open ? (
		<motion.section
			initial={
				content.root === true
					? false
					: {
							opacity: 0,
						}
			}
			animate={{
				opacity: 1,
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
							(count === 0 && props.rows === undefined) ||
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
					{count === 0 || props.rows !== undefined ? null : (
						<SearchInput
							className={StudioInputClassName}
							placeholder={`Search ${content.title.toLowerCase()}…`}
							value={search.query}
							onValueChangeFn={search.setQueryFn}
						/>
					)}
				</div>
				<MotionScrollable
					layoutScroll
					className="relative min-h-0 flex-1"
					data-ui="StudioCollectionPanelList"
				>
					{props.rows !== undefined ? (
						props.rows.renderFn(controller.editFn, controller.canNavigateFn)
					) : (
						<div className="relative grid min-w-0 auto-rows-fr gap-2">
							{/* Rows that join the list fade in; removed rows leave at once. */}
							<AnimatePresence initial={false}>
								{search.matchingOptions.map((option) => {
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
													{(props.renderItemContentFn ?? renderLabelFn)(
														index,
														option.label,
													)}
												</Button>
												<div className="relative z-10 justify-self-end">
													<StudioCollectionActions
														index={index}
														count={count}
														onDuplicateFn={
															props.onDuplicateFn === undefined
																? undefined
																: () => {
																		controller.duplicateFn(
																			index,
																		);
																	}
														}
														onRemoveFn={
															props.onRemoveFn === undefined
																? undefined
																: () => controller.removeFn(index)
														}
														onMoveFn={
															props.onMoveFn === undefined
																? undefined
																: (direction) =>
																		controller.moveFn(
																			index,
																			direction,
																		)
														}
														removeAvailable={
															props.removeDisabledFn?.(index) !== true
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
					{props.rows !== undefined || search.matchingOptions.length !== 0 ? null : (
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
									count === 0
										? `No ${content.title.toLowerCase()} yet`
										: "No matches found"
								}
								description={count === 0 ? undefined : "Try a different search."}
								action={
									count === 0 && content.createLabel !== undefined ? (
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
	) : null;
};

/** The one collection editor: the open button, the list pane and the Create/Edit entry pane of one selection. */
export const StudioCollectionPanel = (props: StudioCollectionPanelProps) => {
	const {
		dataUi,
		content,
		count,
		addChoiceTitle = `Add to ${content.title}`,
		error,
		children,
	} = props;
	const controller = useStudioCollectionPanelController({
		...props,
		selection: props.rows,
		listTitle: content.title,
		entryTitle: content.entryTitle,
		root: content.root === true,
		inline: content.inline === true,
		initialOpen: content.initialOpen,
		initialOpenToList: content.initialOpenToList,
	});
	const search = useStudioCollectionSearch(props.rows === undefined ? props : undefined);
	const Icon = content.icon ?? List;
	const { activeIndex, selectionKey } = controller;
	const entryTitle =
		activeIndex === undefined
			? content.entryTitle
			: (content.entryTitleFn?.(activeIndex) ?? content.entryTitle);
	const list = (
		<CollectionList
			props={props}
			addChoiceTitle={addChoiceTitle}
			controller={controller}
			search={search}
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
		<section
			className="grid min-w-0 gap-4 data-[ui-root=true]:flex data-[ui-root=true]:min-h-0 data-[ui-root=true]:flex-1 data-[ui-root=true]:flex-col"
			{...readDataUiFn({
				dataUi,
				state: {
					root: renderListLocally,
				},
			})}
		>
			{renderListLocally ? null : (
				<div className="flex min-w-0 items-center gap-3">
					<StudioPanelOpenButton
						data-action={content.openAction}
						label={content.openLabel}
						count={count}
						onOpenFn={controller.openFn}
					/>
					{content.afterOpenButtonFn?.(controller.openFn)}
				</div>
			)}
			{error === undefined ? null : (
				<span className="mt-1.5 text-xs text-danger">{error}</span>
			)}
			{renderListLocally ? list : null}
			{!renderListLocally && controller.open && controller.target !== null
				? createPortal(list, controller.target)
				: null}
			{!controller.childOpen || controller.childTarget === null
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
							className="col-start-1 row-start-1 grid min-w-0 content-start gap-4"
							data-ui="StudioCollectionEntryPanel"
							data-ui-title={content.entryTitle}
						>
							{controller.creating || activeIndex !== undefined ? (
								<EntryFrame
									scope={controller.childScope}
									key={controller.creating ? "create" : `edit-${selectionKey}`}
								>
									<StudioFormPanelScopeContext value={controller.childScope}>
										<FormSectionDivider
											title={
												controller.creating ? addChoiceTitle : entryTitle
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
												options={props.addOptions ?? []}
												onChooseFn={controller.chooseFn}
												focusShortcuts
											/>
										) : null}
										{!controller.creating && activeIndex !== undefined ? (
											<div key={selectionKey}>{children(activeIndex)}</div>
										) : null}
									</StudioFormPanelScopeContext>
								</EntryFrame>
							) : null}
						</motion.section>,
						controller.childTarget,
					)}
		</section>
	);
};
