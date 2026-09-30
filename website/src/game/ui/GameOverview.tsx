import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";

export function GameOverview({
	heading: Heading = "h2",
	examples = "all",
	autoStartProduction = true,
}: {
	readonly heading?: "h1" | "h2";
	readonly examples?: "all" | "intro";
	readonly autoStartProduction?: boolean;
}) {
	return (
		<section
			data-ui="GameOverview"
			className="game wrap section"
			id="game"
		>
			<div className="section-intro">
				<Heading>
					A whole lot can happen
					<br />
					on a little board.
				</Heading>
				<p>
					Curiosity is a good reason to try something. Put things together, use a tool in
					an unexpected way, and discover what happens next. Gather resources, build
					workshops, and make yourself at home. Just remember: the world you’re building
					has a life of its own.
				</p>
			</div>
			<div className="starting-point">
				<div className="board-preview">
					<img
						src="/media/starting-board.webp"
						width="1600"
						height="1156"
						loading="lazy"
						alt="A starting board in Serakki: a small camp, trees, tools, a well, and portals, with plenty of space to build."
					/>
				</div>
				<div className="starting-copy">
					<h3>
						Your starting point.
						<br />
						Your way from here.
					</h3>
					<p>A few supplies, a little camp, and plenty of room to ask: what if?</p>
					<p>
						Build carefully or follow a ridiculous hunch. You might discover a new
						recipe, make a glorious mess, or get your save into a hopeless corner. Start
						again, try another way, or carry on with the consequences.
					</p>
					<p>You don’t have to get it right. Just stay curious.</p>
				</div>
			</div>
			<div
				className="clips"
				data-ui-layout={examples === "intro" ? "copy-first" : undefined}
			>
				<figure>
					<BoardDemo
						demo="campfire"
						poster="/media/board-demo/poster.webp"
						alt="Firewood, flint and steel, a campfire, and paper in Serakki."
					>
						Add firewood to the campfire, light it with flint and steel, then try
						burning the paper.
					</BoardDemo>
					<figcaption className="clip-copy">
						<span className="highlight-label">01 / A little common sense</span>
						<h3>Just as you’d expect.</h3>
						<p className="clip-lead">
							A little kindling. A spark. You know how this goes.
						</p>
						<p>
							Feed the cold campfire, strike the flint and steel, and watch a useful
							little fire come to life. Then bring the paper closer. Some discoveries
							are warm. Others leave you with ash.
						</p>
						<p className="clip-note">
							<strong>One thing leads to another.</strong>A recipe can be the
							beginning of an experiment, rather than the end of it.
						</p>
					</figcaption>
				</figure>
				<figure>
					<BoardDemo
						demo="tools"
						poster="/media/board-demo/tools-poster.webp"
						alt="Scissors, a dirty scrubbing brush, and boar bristles arranged side by side in Serakki."
					>
						Trim the dirty brush and watch the dirt spread to the scissors. Add fresh
						bristles to restore the brush.
					</BoardDemo>
					<figcaption className="clip-copy">
						<span className="highlight-label">02 / A less respectable idea</span>
						<h3>Less obvious. Still works.</h3>
						<p className="clip-lead">
							A dirty brush. Clean scissors. What could possibly go wrong?
						</p>
						<p>
							Give the brush a trim and the scissors take some of the mess with them.
							Fresh bristles can put the brush back together, but cleaning up one
							thing doesn’t magically clean up everything else.
						</p>
						<p className="clip-note">
							<strong>The dirt goes somewhere.</strong>
							Tools change what they touch. Sometimes what they touch changes the
							tools.
						</p>
					</figcaption>
				</figure>
				{examples === "all" ? (
					<>
						<figure>
							<BoardDemo
								demo="water"
								poster="/media/board-demo/water-poster.webp"
								alt="A bucket of water and an empty well in Serakki."
							>
								Drop the bucket of water onto the empty well. See where the water
								ends up.
							</BoardDemo>
							<figcaption className="clip-copy">
								<span className="highlight-label">03 / Take it literally</span>
								<h3>Exactly what you asked for.</h3>
								<p className="clip-lead">
									You have a bucket of water. You have a well. An excellent plan.
								</p>
								<p>
									Bring them together and see what the world makes of your
									instructions. The water ends up in the well, along with a small
									reminder that getting what you asked for isn’t always getting
									what you meant.
								</p>
								<p className="clip-note">
									<strong>Perfectly reasonable. Slightly ridiculous.</strong>
									Serakki has a straight face and occasionally a very literal
									sense of humour.
								</p>
							</figcaption>
						</figure>
						<figure>
							<BoardDemo
								demo="animals"
								poster="/media/board-demo/animals-poster.webp"
								alt="A beagle puppy and a fawn side by side in Serakki."
							>
								Bring the puppy and the fawn together. They can stay like this.
							</BoardDemo>
							<figcaption className="clip-copy">
								<span className="highlight-label">04 / Make a little company</span>
								<h3>Two little lives. One happy accident.</h3>
								<p className="clip-lead">
									A curious puppy meets an equally curious fawn.
								</p>
								<p>
									Bring them together and leave the busywork for a moment. The
									board is home to more than resources and recipes. Sometimes the
									best thing you can make is a little company.
								</p>
								<p className="clip-note">
									<strong>Not every discovery needs a job.</strong>
									There’s room for useful things, unlikely things, and things you
									simply like having around.
								</p>
							</figcaption>
						</figure>
					</>
				) : null}
			</div>
			<div className="game-highlights">
				<article className="game-highlight">
					<img
						src="/media/forest-portal.webp"
						width="384"
						height="384"
						loading="lazy"
						alt=""
					/>
					<span className="highlight-label">Discover</span>
					<h3>Put two things together. See what happens.</h3>
					<p>
						Drag one item onto another and follow your curiosity. Discover useful
						recipes, unlikely combinations, and ideas the game takes a little too
						literally. Sometimes there’s a very dry joke. It won’t necessarily explain
						itself.
					</p>
				</article>
				<article className="game-highlight">
					<img
						src="/media/base-camp.webp"
						width="384"
						height="384"
						loading="lazy"
						alt=""
					/>
					<span className="highlight-label">Build</span>
					<h3>A little world with a working economy.</h3>
					<p>
						Inspired by classics like The Settlers II and III, Serakki connects
						resources, workshops, and production chains. Keep your workshops supplied,
						put your tools to work, and turn humble materials into something worth
						building.
					</p>
				</article>
				<article className="game-highlight">
					<img
						src="/media/cow.webp"
						width="384"
						height="384"
						loading="lazy"
						alt=""
					/>
					<span className="highlight-label">Live with your choices</span>
					<h3>Cozy doesn’t mean consequence-free.</h3>
					<p>
						Take your time and build something you care about. But if you choose to be
						reckless, destructive, or downright brutal, the game won’t step in to spare
						you the consequences. A peaceful little world is still a world you can hurt.
					</p>
				</article>
			</div>
			<div className="more-features">
				<div className="more-heading">
					<h3>And there’s more…</h3>
				</div>
				<div className="feature-track">
					<article>
						<h3>Plant something. Watch it grow.</h3>
						<p>
							Grow crops, gather your harvest, and find out what you can make with it.
							Your fields are part of the same little world as your workshops,
							animals, and occasionally questionable experiments.
						</p>
					</article>
					<article>
						<h3>Build a place of your own.</h3>
						<p>
							Start small, add buildings and workshops, and give your discoveries a
							home. Set up production and let it run while you decide what your world
							needs next.
						</p>
					</article>
					<article>
						<h3>The animals have a life too.</h3>
						<p>
							Raise animals and discover how they interact with each other. Bringing
							two creatures together can be just as interesting as trying a new
							recipe. Possibly less predictable.
						</p>
					</article>
					<article>
						<h3>There’s more beyond this board.</h3>
						<p>
							Step through a portal to a fresh board with room to build something new.
							Travel between your spaces while the others keep working, or send
							supplies through a portal on their own.
						</p>
					</article>
					<article>
						<h3>Make room for your next idea.</h3>
						<p>
							Every item takes up a cell, so making good use of space is part of the
							game. Keep an eye on how much room you have, decide what to keep on
							hand, and leave space for your workshops’ output and your next
							discovery.
						</p>
					</article>
					<article>
						<h3>Little things, lovely details.</h3>
						<p>
							High-resolution artwork gives buildings, creatures, and everyday objects
							their own character. Music and small sound cues bring a little more life
							to the world you’re making.
						</p>
					</article>
					<article>
						<h3>Pick up where you left off.</h3>
						<p>
							Play offline and save your world, including work in progress. Come back
							when you feel like it, or try a whole new game made by another player in
							the Serakki Editor.
						</p>
					</article>
				</div>
			</div>
			<ProductionDemo autoStart={autoStartProduction} />

			<p className="game-note">
				Play offline. Keep your progress. Come back to your little world.
			</p>
		</section>
	);
}
