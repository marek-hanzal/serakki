import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";

/** Renders credits above a soft scrim; portrait motion keeps its viewport-owned layers. */
export const About = () => {
	const { translate } = useGameTranslation();
	const router = useRouter();
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			event.preventDefault();
			void router.navigate({
				to: "/main-menu",
			});
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		router,
	]);

	return (
		<div
			className="relative isolate before:pointer-events-none before:absolute before:-inset-6 before:-z-10 before:rounded-4xl before:bg-canvas/90 before:blur-2xl"
			data-ui="About"
		>
			<div className="relative z-10 grid gap-6 text-left">
				<h1 className="text-3xl font-semibold tracking-tight">
					{translate("About Serakki")}
				</h1>
				<p className="leading-7 text-muted">
					{translate(
						"Serakki is about how things interact, what they can produce and what you discover along the way. A world where “what if?” tends to get out of hand.",
					)}
				</p>
				<section className="grid gap-3 border-t border-line/70 pt-5">
					<p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">
						{translate("Project credits")}
					</p>
					<p className="text-sm leading-6 text-muted">
						{translate(
							"I’m Marek Hanzal. I make Serakki with plenty of AI in the code, artwork and music. The ideas, direction and “just one more thing” are mine.",
						)}
					</p>
					<p className="text-sm leading-6 text-muted">
						{translate(
							"The digital crew: GPT-5.4, GPT-5.5, GPT-5.6, GPT-6 Sol, GPT-6.1 Sol and Astra.",
						)}
					</p>
					<p className="border-t border-line/70 pt-4 text-sm leading-6 text-muted">
						{translate(
							"With love and thanks to my wife, Šárka Hanušová, for the inspiration. And to you, for giving this world a bit of your time.",
						)}
					</p>
				</section>
				<LinkButtonLink
					data-action="go back"
					className="inline-flex w-fit items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
					to="/main-menu"
				>
					<ArrowLeft className="size-4" />
					{translate("Back")}
				</LinkButtonLink>
			</div>
		</div>
	);
};
