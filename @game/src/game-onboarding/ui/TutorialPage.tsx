import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import { match } from "ts-pattern";
import type { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";
import { TutorialExample } from "~/game-onboarding/ui/TutorialExample";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

export const TutorialPage = ({
	page,
}: {
	readonly page: Exclude<useGameEntryController.Page, "letter">;
}) => {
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
								spaceUid={TutorialUid.space.axe}
							/>
							<TutorialExample
								key="fire"
								title="Just one spark"
								copy="Drag the fire starter onto the firepit. Now that's cozy."
								spaceUid={TutorialUid.space.fire}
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
								"You can still grab them, move them, or try things out with them.",
							)}
						</p>
						<div className="mt-6 grid grid-cols-2 gap-5">
							<TutorialExample
								key="puppy"
								title="Plans of its own"
								copy="Grab the puppy and move it somewhere else. Soon it will be off again."
								spaceUid={TutorialUid.space.puppy}
							/>
							<TutorialExample
								key="puppy-play"
								title="The pillow has no chance"
								copy="Drag the pillow onto the puppy. It can take it from there."
								spaceUid={TutorialUid.space.puppyPlay}
							/>
						</div>
					</>
				))
				.with(2, () => (
					<>
						<p className="mt-2 text-base leading-6 text-muted">
							{translate(
								"Click the camp and start making a campfire in its detail panel. The wood and stone are waiting in the play area.",
							)}
						</p>
						<TutorialExample spaceUid={TutorialUid.space.production} />
					</>
				))
				.with(3, () => (
					<>
						<p className="mt-2 max-w-[700px] text-base leading-6 text-muted">
							{translate("Portals connect different places.")}
							<br />
							{translate("Click this one, then use the other to come back.")}
						</p>
						<TutorialExample spaceUid={TutorialUid.space.portalCamp} />
					</>
				))
				.with(4, () => <SpaceCadencePage />)
				.exhaustive()}
		</>
	);
};

const SpaceCadencePage = () => {
	const { translate } = useGameTranslation();
	return (
		<div
			className="mt-3 space-y-6 text-base leading-7 text-muted"
			data-ui="TutorialSpaceCadence"
		>
			<p className="max-w-[760px]">
				{translate("Go exploring. Other places keep moving at the same pace.")}
			</p>
			<div className="grid grid-cols-2 gap-5">
				<div className="rounded-xl border border-line bg-surface-raised p-5">
					<h2 className="font-semibold text-foreground">{translate("Here with you")}</h2>
					<p className="mt-3">{translate("Everything carries on at its usual pace.")}</p>
				</div>
				<div className="rounded-xl border border-line bg-surface-raised p-5">
					<h2 className="font-semibold text-foreground">
						{translate("While you're away")}
					</h2>
					<p className="mt-3">
						{translate("Movement, work and growth continue at their usual pace.")}
					</p>
				</div>
			</div>
			<p>{translate("The whole world pauses when you pause the game.")}</p>
			<p className="text-sm text-subtle">
				{translate("Day and night carry on as usual, wherever you are.")}
			</p>
		</div>
	);
};
