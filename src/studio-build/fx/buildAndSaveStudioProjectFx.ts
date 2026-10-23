import { Effect, Fiber } from "effect";
import { saveStudioBuildFx } from "~/studio-build/fx/saveStudioBuildFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";

export namespace buildAndSaveStudioProjectFx {
	export interface Props extends Omit<saveStudioBuildFx.Props, "artifact"> {
		readonly projectId: string;
	}
}

/** Prepares the selected project's saved output version, then uses Studio's exact artifact writer. */
export const buildAndSaveStudioProjectFx = Effect.fn("buildAndSaveStudioProjectFx")(function* (
	props: buildAndSaveStudioProjectFx.Props,
) {
	yield* Effect.try(() => props.signal.throwIfAborted());
	if (!props.isCurrentFn())
		return yield* Effect.fail(new Error("The project list changed. Try the download again."));
	yield* Effect.sync(() =>
		props.onProgressFn({
			completed: 0,
			total: 0,
			file: "Preparing your Serapack…",
		}),
	);
	const builds = yield* StudioBuildRepository;
	const artifact = yield* Effect.scoped(
		Effect.gen(function* () {
			const preparation = yield* Effect.forkScoped(
				builds.buildProjectFx({
					projectId: props.projectId,
				}),
			);
			// Interrupt preparation, then join its complete Exit before the writer acquires ownership.
			yield* Effect.acquireRelease(
				Effect.sync(() => {
					const abortFn = () => preparation.interruptUnsafe();
					if (props.signal.aborted) abortFn();
					else
						props.signal.addEventListener("abort", abortFn, {
							once: true,
						});
					return abortFn;
				}),
				(abortFn) => Effect.sync(() => props.signal.removeEventListener("abort", abortFn)),
			);
			return yield* Fiber.join(preparation);
		}),
	);
	return yield* saveStudioBuildFx({
		...props,
		artifact,
	});
});
