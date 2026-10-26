import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { BackButton } from "~/ui/ui/BackButton";
import { useAboutController } from "~/launcher/ui/useAboutController";

/** Renders project and authorship credits for the normalized About page. */
export const About = () => {
	const { translate } = useGameTranslation();

	const controller = useAboutController();

	return (
		<div
			className="relative isolate"
			data-ui="About"
		>
			<div className="relative z-10 grid gap-4 text-center">
				<h1 className="text-2xl font-semibold">{translate("About Serakki")}</h1>
				<p className="leading-7 text-muted">
					{translate(
						"Serakki is about how things interact, what they can produce and what you discover along the way. A little world where “what if?” tends to get out of hand.",
					)}
				</p>
				<section className="border-t border-line pt-4 text-left">
					<p className="text-xs font-semibold uppercase tracking-[0.2em] text-subtle">
						{translate("Project credits")}
					</p>
					<p className="mt-2 text-sm leading-6 text-muted">
						{translate(
							"I’m Marek Hanzal. I make Serakki with plenty of AI in the code, artwork and music. The ideas, direction and “just one more thing” are mine.",
						)}
					</p>
					<p className="mt-2 text-sm leading-6 text-muted">
						{translate(
							"The digital crew: GPT-5.4, GPT-5.5, GPT-5.6, GPT-6 Sol, GPT-6.1 Sol and Astra.",
						)}
					</p>
					<p className="mt-3 text-sm leading-6 text-muted">
						{translate(
							"With love and thanks to my wife, Šárka Hanušová, for the inspiration. And to you, for giving this little world a bit of your time.",
						)}
					</p>
				</section>
				{controller.error === undefined ? null : (
					<p
						className="text-sm text-danger"
						data-ui="AboutNavigationError"
					>
						{translate("Navigation failed:")} {translate(controller.error)}
					</p>
				)}
				<BackButton
					cursorIntent={controller.pending ? "progress" : undefined}
					disabled={controller.pending}
					onClick={controller.backFn}
				/>
			</div>
		</div>
	);
};
