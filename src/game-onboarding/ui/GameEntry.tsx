import { match } from "ts-pattern";
import { ArrowLeft, ArrowRight, Sparkles, House } from "lucide-react";
import { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";
import { TutorialExample } from "~/game-onboarding/ui/TutorialExample";
import { TutorialControls } from "~/game-onboarding/ui/TutorialControls";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { ResourceMarkdown } from "~/resource-delivery/ui/ResourceMarkdown";
import { MarkdownResourceImage } from "~/resource-delivery/ui/MarkdownResourceImage";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { GameEntry as PreparedGameEntry } from "~/game-onboarding/type/GameEntry";
import "./onboarding.css";

const Letter = ({ entry }: { readonly entry: PreparedGameEntry }) => {
	const { translateGameFn } = useGamePackTranslation();
	return (
		<div
			className="mt-4 flex max-h-[50vh] items-start gap-12 overflow-y-auto pr-2"
			data-ui="SerapackLetter"
		>
			<ResourceMarkdown
				className="min-w-0 flex-1 text-base leading-7"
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
			{entry.hero === undefined ? null : (
				<MediaImage
					src={entry.hero}
					className="sticky top-0 mt-3 size-48 shrink-0 object-contain"
					draggable={false}
				/>
			)}
		</div>
	);
};

/** The host's post-Enter action is the only path from this static welcome to the installed Game. */
export const GameEntry = (props: useGameEntryController.Props) => {
	const { state, previousFn, nextFn, skipFn, returnFn } = useGameEntryController(props);
	const { translate } = useGameTranslation();
	if (state.kind === "failed") throw state.error;
	if (state.kind === "loading")
		return (
			<div className="size-full [background:var(--ak-game-entry-background)]">
				<LoadingScreen delayMs={500} />
			</div>
		);
	const { entry, page, pending } = state;
	const letter = page === "letter";
	const hasLetter = (entry.config.meta.introduction?.trim().length ?? 0) > 0;
	const copy = match(page)
		.with(0, () => ({
			title: "Things have a lot to say.",
			step: "1 of 4 · Interaction",
		}))
		.with(1, () => ({
			title: "Someone can't sit still.",
			step: "2 of 4 · A living world",
		}))
		.with(2, () => ({
			title: "Try making something.",
			step: "3 of 4 · Production",
		}))
		.with(3, () => ({
			title: "The world goes on.",
			step: "4 of 4 · Portals",
		}))
		.with("letter", () => ({
			title: entry.config.meta.title,
			step: "Your story begins",
		}))
		.exhaustive();
	const nextLabel = match({
		pending,
		page,
		hasLetter,
	})

		.with(
			{
				page: "letter",
			},
			() => "Enter the world",
		)
		.with(
			{
				page: 3,
				hasLetter: false,
			},
			() => "Enter the world",
		)
		.with(
			{
				page: 3,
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
					className={`${ModalStyle.panel} max-h-full overflow-y-auto p-8`}
					style={{
						width: page === 2 ? 1200 : 960,
						padding: page === 2 ? 20 : 32,
						viewTransitionName: "serakki-tutorial-panel",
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
						style={{
							viewTransitionName: "serakki-tutorial-page",
						}}
					>
						{letter ? (
							<Letter entry={entry} />
						) : (
							<>
								<TutorialPage page={page} />

								<TutorialControls
									dense={page === 2}
									portal={page === 3}
								/>
							</>
						)}
					</div>
					<footer
						className="mt-7 flex items-center justify-between border-t border-line pt-5"
						style={{
							viewTransitionName: "serakki-tutorial-navigation",
							...(page === 2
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
								letter || (page === 3 && !hasLetter)
									? "enter world"
									: "next tutorial screen"
							}
							disabled={pending}
							className="gap-3"
							onClick={nextFn}
						>
							{translate(nextLabel)}
							<ArrowRight className="size-4" />
						</PrimaryButton>
					</footer>
				</section>
			</main>
		</GamePackTranslationProvider>
	);
};

const PackTitle = ({ title }: { readonly title: string }) => {
	const { translateGameFn } = useGamePackTranslation();
	return translateGameFn("title", title);
};

const TutorialPage = ({ page }: { readonly page: 0 | 1 | 2 | 3 }) => {
	const { translate } = useGameTranslation();
	return (
		<>
			{" "}
			{match(page)
				.with(0, () => (
					<>
						<p className="mt-2 max-w-[700px] text-base leading-6 text-muted">
							{translate("Drag one thing onto another and see what happens.")}
							<br />
							{translate(
								"Direction matters too. An axe splits a log; a log rarely splits an axe.",
							)}
						</p>
						<div className="mt-6 grid grid-cols-2 gap-5">
							<TutorialExample
								key="axe"
								title="From log to firewood"
								copy="Drag the axe onto the log. The axe stays; the log changes."
								templateUid="axe-example"
							/>
							<TutorialExample
								key="fire"
								title="Just one spark"
								copy="Drag the fire starter onto the firepit. A little cozier already."
								templateUid="fire-example"
							/>
						</div>
					</>
				))
				.with(1, () => (
					<>
						<p className="mt-2 max-w-[700px] text-base leading-6 text-muted">
							{translate(
								"Some things have a mind of their own and move by themselves.",
							)}
							<br />
							{translate(
								"You can still grab them, move them, and see what works with them.",
							)}
						</p>
						<div className="mt-6 grid grid-cols-2 gap-5">
							<TutorialExample
								key="puppy"
								title="Plans of its own"
								copy="Grab the puppy and move it somewhere else. Soon it will be off again."
								templateUid="puppy-example"
							/>
							<TutorialExample
								key="puppy-play"
								title="The pillow has no chance"
								copy="Drag the pillow onto the puppy. It can take it from there."
								templateUid="puppy-play-example"
							/>
						</div>
					</>
				))
				.with(2, () => (
					<>
						<p className="mt-2 text-base leading-6 text-muted">
							{translate(
								"Click the camp and make a campfire. The wood and stone are ready.",
							)}
						</p>
						<TutorialExample templateUid="production-example" />
					</>
				))
				.with(3, () => (
					<>
						<p className="mt-2 max-w-[700px] text-base leading-6 text-muted">
							{translate("Portals connect different places.")}
							<br />
							{translate("Click this one, then use the other to come back.")}
						</p>
						<TutorialExample templateUid="portal-camp-example" />
					</>
				))
				.exhaustive()}
		</>
	);
};
