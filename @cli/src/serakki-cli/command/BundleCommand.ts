import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { join } from "node:path";
import { stageBundledGamesFx } from "~cli/game-catalog/fx/stageBundledGamesFx";

export const BundleCommand = Command.make(
	"bundle",
	{
		projects: Flag.Directory("project").pipe(
			Flag.atLeast(1),
			Flag.withDescription("Built project; first is default, repeat for additional games."),
		),
		tutorial: Flag.Directory("tutorial").pipe(
			Flag.withDescription("Built tutorial project; every edition ships it outside the catalog."),
		),
		outputDirectory: Flag.String("output").pipe(
			Flag.withDescription(
				"New bundle directory; an existing destination is never replaced.",
			),
		),
		mode: Flag.Literals("mode", [
			"game",
			"mini",
		]).pipe(Flag.withDefault("game")),
	},
	({ projects, tutorial, outputDirectory, mode }) =>
		Effect.gen(function* () {
			const [source, ...otherProjects] = projects;
			if (source === undefined) return yield* Effect.fail(new Error("Select a project."));
			if (mode === "mini" && otherProjects.length > 0)
				return yield* Effect.fail(
					new Error("A Mini distribution accepts only its default game."),
				);
			const staged = yield* stageBundledGamesFx({
				source: join(source, "build"),
				packs: otherProjects.map((project) => join(project, "build")),
				tutorial: join(tutorial, "build"),
				outputDirectory,
			});
			yield* Console.log(`Bundled ${staged}.`);
		}),
).pipe(Command.withDescription("Bundle prepared projects without rebuilding their packs."));
