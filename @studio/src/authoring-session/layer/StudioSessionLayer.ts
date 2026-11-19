import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";

const StudioUnsavedChangesLayer = Layer.effect(
	StudioUnsavedChanges,
	Effect.acquireRelease(
		createStudioUnsavedChangesOwnerFx().pipe(
			Effect.tap((owner) => Atom.set(StudioUnsavedChangesOwnerAtom, owner)),
		),
		() => Atom.set(StudioUnsavedChangesOwnerAtom, undefined),
	),
);

const StudioBoardGameLayer = Layer.effect(
	StudioBoardGameResource,
	Effect.acquireRelease(
		createStudioBoardGameResourceFx().pipe(
			Effect.tap((owner) => Atom.set(StudioBoardGameResourceOwnerAtom, owner)),
		),
		(owner) =>
			owner.shutdownFx.pipe(
				// Scope finalizers have no typed error channel; retain the entire fatal Cause as their defect.
				Effect.catchCause((cause) => Effect.die(cause)),
				Effect.ensuring(Atom.set(StudioBoardGameResourceOwnerAtom, undefined)),
			),
	),
);

/** One Studio authority with host-provided dependencies and registry-local UI projections. */
export const StudioSessionLayer = Layer.mergeAll(StudioUnsavedChangesLayer, StudioBoardGameLayer);
