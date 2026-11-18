const stories = {
	curiosity: {
		title: "Follow a hunch.",
		emphasis: "Make a mess.",
	},
	making: {
		title: "Cute on the surface…",
		emphasis: "…dark secrets underneath.",
	},
	authoring: {
		title: "Your world.",
		emphasis: "Your weird rules.",
	},
};
export function HomeStory({ story }: { readonly story: keyof typeof stories }) {
	const content = stories[story];
	return (
		<h2 className="text-[64px]">
			<span data-nosnippet="">
				{content.title}
				<br />
				<em>{content.emphasis}</em>
			</span>
		</h2>
	);
}
