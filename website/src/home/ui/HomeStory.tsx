interface Story {
	readonly title: string;
	readonly emphasis: string;
	readonly description?: string;
}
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
	arrival: {
		title: "Serakki Mini",
		emphasis: "Come on in.",
		description: "Your first little Serakki world. Free to download, yours to explore offline.",
	},
} satisfies Record<string, Story>;
export function HomeStory({ story }: { readonly story: keyof typeof stories }) {
	const content: Story = stories[story];
	return (
		<>
			<h2>
				{content.title}
				<br />
				<em>{content.emphasis}</em>
			</h2>
			{content.description !== undefined && <p>{content.description}</p>}
		</>
	);
}
