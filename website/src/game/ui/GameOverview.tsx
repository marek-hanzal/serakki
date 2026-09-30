export function GameOverview({ heading: Heading = "h2" }: { readonly heading?: "h1" | "h2" }) {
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
						src="/media/starting-board.png"
						width="2698"
						height="1948"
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
			<div className="clips">
				<figure>
					<video
						autoPlay
						muted
						loop
						playsInline
						controls
						preload="metadata"
						poster="/media/fire.jpg"
						width="960"
						height="620"
					>
						<source
							src="/media/fire.mp4"
							type="video/mp4"
						/>
					</video>
					<figcaption>
						<h3>Just as you’d expect.</h3>
						<p>
							Some combinations make perfect sense. You probably already know what to
							try.
						</p>
					</figcaption>
				</figure>
				<figure>
					<video
						autoPlay
						muted
						loop
						playsInline
						controls
						preload="metadata"
						poster="/media/tools.jpg"
						width="960"
						height="620"
					>
						<source
							src="/media/tools.mp4"
							type="video/mp4"
						/>
					</video>
					<figcaption>
						<h3>Less obvious. Still works.</h3>
						<p>Other combinations take a little imagination. Give them a try.</p>
					</figcaption>
				</figure>
				<figure>
					<video
						autoPlay
						muted
						loop
						playsInline
						controls
						preload="metadata"
						poster="/media/water.jpg"
						width="960"
						height="620"
					>
						<source
							src="/media/water.mp4"
							type="video/mp4"
						/>
					</video>
					<figcaption>
						<h3>Exactly what you asked for.</h3>
						<p>
							You might get what you expected. Just a little more literally than you
							meant.
						</p>
					</figcaption>
				</figure>
				<figure>
					<video
						autoPlay
						muted
						loop
						playsInline
						controls
						preload="metadata"
						poster="/media/unexpected.jpg"
						width="960"
						height="620"
					>
						<source
							src="/media/unexpected.mp4"
							type="video/mp4"
						/>
					</video>
					<figcaption>
						<h3>Cute. Until it surprises you.</h3>
						<p>
							It’s a sweet little world. That doesn’t mean you’ll always see what’s
							coming.
						</p>
					</figcaption>
				</figure>
			</div>
			<div className="game-highlights">
				<article className="game-highlight">
					<img
						src="/media/forest-portal.png"
						width="240"
						height="240"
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
						src="/media/base-camp.png"
						width="240"
						height="240"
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
						src="/media/cow.png"
						width="240"
						height="240"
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
			<div className="game-screenshot">
				<img
					src="/media/game-production.png"
					width="2984"
					height="1736"
					loading="lazy"
					alt="Production in Serakki: Base Camp recipes for lumber camps, stonemason camps, and houses, with their materials and crafting times."
				/>
			</div>

			<p className="game-note">
				Play offline. Keep your progress. Come back to your little world.
			</p>
		</section>
	);
}
