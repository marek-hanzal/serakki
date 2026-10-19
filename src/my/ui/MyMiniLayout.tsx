import { ArrowLeft } from "lucide-react";
import type { PropsWithChildren } from "react";
import { twMerge } from "tailwind-merge";
import { Canvas } from "~/ui/ui/Canvas";
import { LinkButtonLink } from "~/ui/ui/LinkButton";

/** The two handwritten Mini pages share product identity, without acquiring a catalog or Game. */
export function MyMiniLayout({
	children,
	contentClassName,
}: PropsWithChildren<{
	readonly contentClassName?: string;
}>) {
	return (
		<Canvas>
			<main
				className="flex size-full flex-col overflow-auto bg-[var(--ak-editor-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyMiniLayout"
			>
				<div className="mx-auto flex min-h-full w-264 shrink-0 flex-col px-12 py-8">
					<header className="flex items-center justify-between">
						<LinkButtonLink
							className="inline-flex items-center gap-2 text-sm"
							data-action="return to my games"
							to="/my/games"
							preload={false}
						>
							<ArrowLeft className="size-4" /> My Games
						</LinkButtonLink>
						<p className="text-xl font-bold tracking-[-0.055em]">
							Serakki <span className="italic text-accent">Mini</span>
						</p>
					</header>
					<div className={twMerge("flex flex-1 items-center py-16", contentClassName)}>
						{children}
					</div>
				</div>
			</main>
		</Canvas>
	);
}
