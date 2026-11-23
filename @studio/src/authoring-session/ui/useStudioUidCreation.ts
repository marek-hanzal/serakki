import { useCallback, useState } from "react";
import { Effect } from "effect";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";

export namespace useStudioUidCreation {
	export interface Output {
		/** Allocates one UID; `acceptFn` returning `false` rejects it. Returns whether it was accepted. */
		readonly createFn: (acceptFn: (uid: number) => void | boolean) => boolean;
		/** Allocates `count` distinct UIDs in one batch; `acceptFn` returning `false` rejects them all. */
		readonly createManyFn: (
			count: number,
			acceptFn: (uids: readonly number[]) => void | boolean,
		) => boolean;
		/** The latest allocation failure, cleared by the next accepted allocation. */
		readonly error?: string;
	}
}

/** A synchronous draft batch excludes the current Project and its own newly generated UIDs. */
export const useStudioUidCreation = (): useStudioUidCreation.Output => {
	const project = useStudioProject();
	const [error, setErrorFn] = useState<string>();
	const createManyFn = useCallback(
		(count: number, acceptFn: (uids: readonly number[]) => void | boolean) => {
			try {
				if (!Number.isInteger(count) || count < 0) throw new Error("Invalid UID count.");
				const occupied = new Set(
					readProjectOwnedUidsFn(
						project.config,
						project.resources.map(({ uid }) => uid),
					),
				);
				const uids: number[] = [];
				for (let index = 0; index < count; index += 1) {
					const uid = Effect.runSync(allocateProjectUidFx(occupied));
					occupied.add(uid);
					uids.push(uid);
				}
				if (acceptFn(uids) === false) return false;
				setErrorFn(undefined);
				return true;
			} catch (cause) {
				setErrorFn(cause instanceof Error ? cause.message : String(cause));
				return false;
			}
		},
		[
			project,
		],
	);
	const createFn = useCallback(
		(acceptFn: (uid: number) => void | boolean) =>
			createManyFn(1, (uids) => {
				const uid = uids[0];
				if (uid === undefined) throw new Error("UID generation omitted its result.");
				return acceptFn(uid);
			}),
		[
			createManyFn,
		],
	);
	return {
		createFn,
		createManyFn,
		error,
	};
};
