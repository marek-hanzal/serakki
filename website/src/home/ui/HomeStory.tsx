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
		description:
			"The full game includes the Editor. Invent creatures, recipes and entire economies. Play your idea while you make it.",
	},
	arrival: {
		title: "Serakki Mini",
		emphasis: "Come on in.",
		description:
			"A compact Serakki experience, ready to explore. A free standalone player that keeps growing alongside the full game.",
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
