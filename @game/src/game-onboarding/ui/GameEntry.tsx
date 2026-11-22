import { Scrollable } from "~/primitive/ui/Scrollable";
import { match } from "ts-pattern";
import { ArrowLeft, ArrowRight, Sparkles, House, LoaderCircle } from "lucide-react";
import { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";
import { TutorialPage } from "~/game-onboarding/ui/TutorialPage";
import { TutorialControls } from "~/game-onboarding/ui/TutorialControls";
import { TutorialPages } from "~/game-onboarding/constant/TutorialPages";

import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Button } from "~/primitive/ui/Button";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { ResourceMarkdown } from "~/resource-delivery/ui/ResourceMarkdown";
import { MarkdownResourceImage } from "~/resource-delivery/ui/MarkdownResourceImage";
import type { GameEntry as PreparedGameEntry } from "~/game-onboarding/type/GameEntry";
import "./onboarding.css";

const Letter = ({ entry }: { readonly entry: PreparedGameEntry }) => {
	const { translateGameFn } = useGamePackTranslation();
	return (
		<Scrollable
			className="mt-4 max-h-[50vh] pr-2"
			data-ui="SerapackLetter"
		>
			<ResourceMarkdown
				className="text-base leading-7"
				renderResourceFn={(reference, props) => (
					<MarkdownResourceImage
						reference={reference}
						src={entry.resolveResourceFn(reference)}
						{...props}
					/>
				)}
			>
				{translateGameFn("introduction", entry.config.meta.introduction ?? "")}
			</ResourceMarkdown>
		</Scrollable>
	);
};

/** The host's post-Enter action is the only path from this static welcome to the installed Game. */
export const GameEntry = (props: useGameEntryController.Props) => {
	const { state, previousFn, nextFn, skipFn, returnFn } = useGameEntryController(props);
	const { translate } = useGameTranslation();
	if (state.kind === "failed") throw state.error;
	const { entry, page, pending } = state;
	const tutorialPage = page === "letter" ? undefined : TutorialPages[page];
	const letter = tutorialPage === undefined;
	const hasLetter = (entry.config.meta.introduction?.trim().length ?? 0) > 0;
	const lastPage = page === TutorialPages.length - 1;
	const wide = tutorialPage?.layout === "production";
	const copy =
		tutorialPage === undefined
			? {
					title: entry.config.meta.title,
					step: "Your story begins",
				}
			: tutorialPage;
	const nextLabel = match({
		letter,
		lastPage,
		hasLetter,
	})
		.with(
			{
				letter: true,
			},
			() => "Enter the world",
		)
		.with(
			{
				lastPage: true,
				hasLetter: false,
			},
			() => "Enter the world",
		)
		.with(
			{
				lastPage: true,
			},
			() => "To the letter",
		)
		.otherwise(() => "Continue");
	return (
		<GamePackTranslationProvider config={entry.config}>
			<main
				className="absolute inset-0 z-[100] grid place-items-center [background:var(--ak-game-entry-background)] p-8 text-foreground"
				data-ui="GameEntry"
			>
				<section
					className={`${ModalStyle.panel} flex max-h-full flex-col overflow-hidden`}
					style={{
						width: wide ? 1200 : 960,
						viewTransitionName: "serakki-tutorial-panel",
					}}
				>
					<Scrollable
						style={{
							padding: wide ? 20 : 32,
						}}
					>
						<header
							className="flex items-center justify-between gap-6"
							style={{
								viewTransitionName: "serakki-tutorial-header",
							}}
						>
							<h1 className="flex items-center gap-3 text-2xl font-semibold">
								<Sparkles className="size-5 shrink-0 text-accent" />
								{letter ? <PackTitle title={copy.title} /> : translate(copy.title)}
							</h1>
							<div className="flex shrink-0 items-center gap-4">
								<span className="text-xs whitespace-nowrap text-subtle">
									{translate(copy.step)}
								</span>
								<LinkButton
									data-action="return to main menu"
									disabled={pending}
									className="inline-flex size-8 shrink-0 items-center justify-center text-subtle"
									onClick={returnFn}
									title={translate("Main menu")}
								>
									<House className="size-5" />
								</LinkButton>
							</div>
						</header>
						<div
							inert={pending}
							style={{
								viewTransitionName: "serakki-tutorial-page",
							}}
						>
							{tutorialPage === undefined ? (
								<Letter entry={entry} />
							) : (
								<>
									<TutorialPage page={tutorialPage} />
									<TutorialControls
										dense={wide}
										portal={tutorialPage.layout === "portal"}
									/>
								</>
							)}
						</div>
						<footer
							className="mt-7 flex items-center justify-between border-t border-line pt-5"
							style={{
								viewTransitionName: "serakki-tutorial-navigation",
								...(wide
									? {
											marginTop: 8,
											paddingTop: 8,
										}
									: {}),
							}}
						>
							<div className="flex items-center gap-3">
								{(letter && entry.tutorialSeen) || page === 0 ? null : (
									<Button
										data-action="previous tutorial screen"
										disabled={pending}
										className="gap-2 shadow-none"
										onClick={previousFn}
									>
										<ArrowLeft className="size-4" />
										{translate("Back")}
									</Button>
								)}
							</div>
							{letter ? (
								<span className="text-xs text-subtle">
									{translate("From the author of this Serapack")}
								</span>
							) : (
								<LinkButton
									data-action="skip tutorial"
									disabled={pending}
									onClick={skipFn}
									className="text-sm text-muted"
								>
									{translate("Skip tutorial")}
								</LinkButton>
							)}
							<PrimaryButton
								data-action={
									letter || (lastPage && !hasLetter)
										? "enter world"
										: "next tutorial screen"
								}
								disabled={pending}
								className="gap-3"
								onClick={nextFn}
							>
								{translate(nextLabel)}
								{pending ? (
									<LoaderCircle className="size-4 animate-spin" />
								) : (
									<ArrowRight className="size-4" />
								)}
							</PrimaryButton>
						</footer>
					</Scrollable>
				</section>
			</main>
		</GamePackTranslationProvider>
	);
};

const PackTitle = ({ title }: { readonly title: string }) => {
	const { translateGameFn } = useGamePackTranslation();
	return translateGameFn("title", title);
};
