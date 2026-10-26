import { ArrowRight } from "lucide-react";
import { DesktopDownloads } from "~/desktop-download/ui/DesktopDownloads";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { MyCatalog as Catalog } from "../service/MyCatalog";
import { MyCatalog } from "./MyCatalog";
import { MyDiscordCard } from "./MyDiscordCard";
import { MyGameLayout } from "./MyGameLayout";
import { MyStudioArtwork } from "./MyStudioArtwork";
import { useMyCatalogController } from "./useMyCatalogController";

export function MySerakkiHome({ catalog }: { readonly catalog: Catalog }) {
	const controller = useMyCatalogController({
		catalog,
	});
	const hasDesktopAccess = controller.entitlements.some(
		({ feature }) => feature === "desktop-serakki",
	);
	const hasStudio = controller.entitlements.some(({ feature }) => feature === "studio");
	return (
		<MyGameLayout
			edition="serakki"
			contentClassName="block py-12"
		>
			<section
				className="w-full"
				data-ui="MySerakkiHome"
			>
				<h1 className="mb-8 text-5xl font-bold tracking-tight">
					Come on in.{" "}
					<span className="inline-block -rotate-2 rounded-2xl bg-accent/10 px-3 py-1 italic text-accent">
						Make some trouble.
					</span>
				</h1>
				<MyCatalog controller={controller}>
					{hasStudio ? (
						<ArtworkCardLink
							{...readDataUiFn({
								dataUi: "MyStudioCard",
								state: {
									disabled: controller.navigationBlocked,
								},
							})}
							data-action="open studio"
							to="/my/studio/home"
							preload={false}
							onClick={(event) => {
								if (!controller.readNavigationAdmittedFn()) event.preventDefault();
							}}
							className="hover:border-accent data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
							label="Studio"
							artwork={<MyStudioArtwork className="h-48" />}
							details={<ArrowRight className="mb-1 size-5 shrink-0 text-accent" />}
						/>
					) : null}
					<MyDiscordCard />
				</MyCatalog>
				{hasDesktopAccess ? (
					<section
						className="mt-12 border-t border-line pt-8"
						data-ui="MySerakkiDownloads"
					>
						<DesktopDownloads edition="serakki" />
					</section>
				) : null}
			</section>
		</MyGameLayout>
	);
}
