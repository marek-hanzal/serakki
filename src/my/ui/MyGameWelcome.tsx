import { ArrowRight, Check } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { MyGameLayout } from "./MyGameLayout";

/** Product routes admit current access; this welcome remains available on repeat visits. */
export function MyGameWelcome({ edition }: { readonly edition: "mini" | "serakki" }) {
	const mini = edition === "mini";
	return (
		<MyGameLayout edition={edition}>
			<section
				className="grid w-full grid-cols-[1fr_22rem] items-center gap-16"
				data-ui="MyGameWelcome"
			>
				<div>
					<span className="mb-6 inline-flex items-center gap-2 text-sm text-accent">
						<Check className="size-5" /> {mini ? "Mini" : "Serakki"} is in your games
					</span>
					<h1 className="text-6xl leading-tight font-bold tracking-tight">
						It’s yours.
						<br />
						<span className="italic text-accent">
							{mini ? "Go explore." : "Make some trouble."}
						</span>
					</h1>
					<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
						{mini
							? "Serakki Mini is ready whenever you are. Your first discovery is waiting on the other side."
							: "Your worlds, your rules. Explore Serakki, revisit Mini or make something of your own in Studio."}
					</p>
					<PrimaryButtonLink
						className="mt-8 h-16 w-72 justify-between rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed"
						data-action={`open ${edition} home`}
						to={mini ? "/my/mini/home" : "/my/serakki/home"}
						preload={false}
					>
						Open My Games <ArrowRight className="size-6 shrink-0" />
					</PrimaryButtonLink>
				</div>
				<img
					src={readWebsiteImageSourceFn(
						mini ? "world-homeland-portal" : "world-industrial-portal",
					)}
					alt=""
					className="size-88 object-contain drop-shadow-artwork"
					draggable={false}
				/>
			</section>
		</MyGameLayout>
	);
}
