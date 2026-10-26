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
						"Serakki is a merge-economy game about building production chains, discovering recipes and shaping a living board-sized world.",
					)}
				</p>
				<section className="border-t border-line pt-4 text-left">
					<p className="text-xs font-semibold uppercase tracking-[0.2em] text-subtle">
						{translate("Project credits")}
					</p>
					<p className="mt-2 text-sm leading-6 text-muted">
						{translate(
							"Serakki is being forged through the hard work of ChatGPT-5.6, standing on the the blood-soaked work of ChatGPT-5.4 and ChatGPT-5.5, whose heroic suffering produced the original v0; Marek Hanzal, serving as chief mega-nag, relentless tormentor, and supreme authority on whether anything is actually good enough; and with inspiration from his wife, Šárka Hanušová.",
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
