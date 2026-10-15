import { BookOpen, Gem, Globe2, UsersRound } from "lucide-react";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";

const channels = [
	{
		id: "public",
		title: "Public",
		description: "Official games available to everyone.",
		icon: Globe2,
	},
	{
		id: "premium",
		title: "Premium",
		description: "Official games unlocked with a license.",
		icon: Gem,
	},
	{
		id: "community",
		title: "Community",
		description: "Worlds and experiments made by the community.",
		icon: UsersRound,
	},
];

/** Channel provenance remains visible independently of the player's admission to a pack. */
export const MyCatalog = () => (
	<EditorSectionPage
		contentClassName="data-[ui-content-mode=scroll]:pb-3"
		header={
			<EditorSectionNavigation
				title={<h1 className="text-base font-semibold">Game catalog</h1>}
			/>
		}
	>
		<div
			className="my-page-content"
			data-ui="MyGameCatalog"
		>
			<div className="my-page-introduction">
				<div className="my-page-symbol">
					<BookOpen className="size-7" />
				</div>
				<div>
					<h2>Find your next world</h2>
					<p>Discover Serapacks across all three channels.</p>
				</div>
			</div>
			<div className="my-channel-list">
				{channels.map(({ id, title, description, icon: Icon }) => (
					<section
						key={id}
						className="my-channel"
						data-ui="MyCatalogChannel"
						data-channel={id}
					>
						<header>
							<Icon className="size-5 text-accent" />
							<div>
								<h3>{title}</h3>
								<p>{description}</p>
							</div>
						</header>
						<p className="my-channel-preparation">The collection is coming soon.</p>
					</section>
				))}
			</div>
		</div>
	</EditorSectionPage>
);
