import { getRouteApi, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import { ArrowUpRight } from "lucide-react";
import { Canvas } from "~/ui/ui/Canvas";
import { ButtonLink, PrimaryButtonLink } from "~/ui/ui/Button";

/** Completion belongs to route admission; this hidden Hub page only welcomes the settled account. */
export function MyWelcome() {
	const router = useRouter();
	const search = getRouteApi("/my/welcome").useSearch();
	const continueHref = Effect.runSync(
		resolveAuthReturnFx({
			router,
			value: search.return,
			origins: [
				window.location.origin,
			],
			fallback: new URL(
				router.buildLocation({
					to: "/my/dashboard/catalog",
				}).href,
				window.location.origin,
			).href,
		}),
	);
	return (
		<Canvas>
			<div
				className="grid size-full place-items-center"
				data-ui="MyWelcome"
			>
				<section className="w-[620px] rounded-2xl border border-line bg-surface p-12 shadow-xl">
					<h1 className="m-0 text-4xl font-bold">Welcome to Serakki.</h1>
					<p className="my-6 text-lg leading-relaxed text-muted">
						Your email is confirmed and your account is ready. Make yourself at home in
						the Hub.
					</p>
					<div className="flex gap-4">
						<PrimaryButtonLink
							data-action="continue to app"
							to={continueHref}
						>
							Continue <ArrowUpRight className="ml-2 size-5" />
						</PrimaryButtonLink>
						<ButtonLink
							data-action="open hub"
							to="/my/dashboard"
						>
							Open Serakki Hub
						</ButtonLink>
					</div>
				</section>
			</div>
		</Canvas>
	);
}
