import { Effect, Fiber } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

export namespace ProjectCatalogAtom {
	export interface Input {
		readonly action: "refresh";
	}
}

const ReadRequestAtom = Atom.make<object>({}).pipe(Atom.keepAlive);

const ReadAtom = RendererCommandRuntime.atom((get) => {
	get(ReadRequestAtom);
	return Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		return {
			projects: yield* repository.listProjectsFx,
		};
	}).pipe(
		Effect.onExit(() => Effect.yieldNow),
		// The child owns its yield; a synchronous registry read cannot flush admission away.
		Effect.forkChild({
			startImmediately: true,
		}),
		Effect.flatMap(Fiber.join),
	);
}).pipe(Atom.keepAlive);

/**
 * Shared repository projection; explicit refresh and accepted mutations request fresh reads.
 * A removed project stays listed until the next successful read publishes the new catalogue.
 */
export const ProjectCatalogAtom = Atom.writable(
	(get) => get(ReadAtom),
	(context, _input: ProjectCatalogAtom.Input) => {
		context.set(ReadRequestAtom, {});
	},
).pipe(Atom.keepAlive);
