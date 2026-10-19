import { ArrowRight, Check } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { MyGameLayout } from "./MyGameLayout";

/** The route admits current Mini access before showing this reusable welcome. */
export function MyMiniWelcome() {
	return (
		<MyGameLayout edition="mini">
			<section
				className="grid w-full grid-cols-[1fr_22rem] items-center gap-16"
				data-ui="MyMiniWelcome"
			>
				<div>
					<span className="mb-6 inline-flex items-center gap-2 text-sm text-accent">
						<Check className="size-5" /> Mini is in your games
					</span>
					<h1 className="text-6xl leading-tight font-bold tracking-tight">
						It’s yours.
						<br />
						<span className="italic text-accent">Go explore.</span>
					</h1>
					<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
						Serakki Mini is ready whenever you are. Your first discovery is waiting on
						the other side.
					</p>
					<PrimaryButtonLink
						className="mt-8 h-16 w-72 justify-between rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed"
						data-action="open mini serapacks"
						to="/my/mini/serapacks"
						preload={false}
					>
						Open My Games <ArrowRight className="size-6 shrink-0" />
					</PrimaryButtonLink>
				</div>
				<img
					src={readWebsiteImageSourceFn("world-homeland-portal")}
					alt=""
					className="size-88 object-contain drop-shadow-artwork"
					draggable={false}
				/>
			</section>
		</MyGameLayout>
	);
}
