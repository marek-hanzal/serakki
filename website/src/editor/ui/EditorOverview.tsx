import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
export function EditorOverview({ heading: Heading = "h2" }: { readonly heading?: "h1" | "h2" }) {
	return (
		<section
			data-ui="EditorOverview"
			className="editor wrap section"
			id="editor"
		>
			<div className="editor-title">
				<span className="section-number">01 / THE EDITOR</span>
				<Heading>
					“What if…”
					<br />
					is a great
					<br />
					<em>starting point.</em>
				</Heading>
				<p>
					The bundled game is one starting point. The Editor is an integral part of
					Serakki: anyone can use it to make their own games, worlds, and scenarios for
					others to play. Create your items, recipes, and rules, then jump onto the board
					and try them.
				</p>
			</div>
			<div className="editor-preview">
				<img
					className="editor-screenshot"
					src={readWebsiteImageSourceFn("editor")}
					width="1225"
					height="768"
					loading="lazy"
					alt="The Serakki Editor showing a catalog of buildings, resources, tools, and creatures."
				/>
			</div>
			<div className="editor-journey">
				<article>
					<span className="journey-number">01</span>
					<h3>Make it yours.</h3>
					<p>
						Start with an empty project or import a game, including the bundled one.
						Make your own items, recipes, and rules. Familiar pieces can tell a
						completely different story.
					</p>
				</article>
				<article>
					<span className="journey-number">02</span>
					<h3>Play your idea.</h3>
					<p>
						Jump onto the real game board inside the Editor. Try a combination, follow a
						production chain, and see how it feels. Speed things up, reset, and try
						again.
					</p>
				</article>
				<article>
					<span className="journey-number">03</span>
					<h3>Let someone else loose.</h3>
					<p>
						Export your editable project or build a game package with its art and sound.
						Share it for others to play in Serakki, or bring it back into the Editor and
						keep creating.
					</p>
				</article>
			</div>
			<div className="more-features editor-extras">
				<div className="more-heading">
					<h3>A few more tools for your imagination.</h3>
				</div>
				<div className="feature-track">
					<article>
						<h3>Create the world and its rules.</h3>
						<p>
							Create your own recipes and decide how items react when used together,
							from everyday crafting to wonderfully strange combinations. Set starting
							supplies, board spaces, and portals. Decide which ingredients are
							consumed or borrowed, how long work takes, and what it produces.
						</p>
					</article>
					<article>
						<h3>Give it a life of its own.</h3>
						<p>
							Add automatic production, limited uses, and expiring items. Set
							conditions for when a recipe is available, limit how many items can
							exist, and mix guaranteed results with random quantities or chance
							rewards.
						</p>
					</article>
					<article>
						<h3>See how everything connects.</h3>
						<p>
							Find where an item comes from and what needs it. Follow item
							combinations, production chains, and changes over time. Connections show
							authored relationships; playing the board shows how they feel.
						</p>
					</article>
					<article>
						<h3>Bring your own art and sound.</h3>
						<p>
							Import artwork, music, and sound effects. Preview your resources, see
							where they’re used, choose background tracks, and give interactions
							their own sounds. Recipes can have their own artwork too.
						</p>
					</article>
					<article>
						<h3>Keep your ideas together.</h3>
						<p>
							Search your item catalog, mark work in progress as drafts, and keep
							notes linked to items and resources. Duplicate recipes to build on an
							idea, and check what depends on an item before deleting it.
						</p>
					</article>
				</div>
			</div>
			<p className="workshop-plan">
				<strong>Steam Workshop — planned.</strong> We plan to let you publish your games to
				Steam Workshop and discover worlds made by other players. For now, you can share
				game packages directly.
			</p>
		</section>
	);
}
