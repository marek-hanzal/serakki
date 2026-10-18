import { Effect, Option } from "effect";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import { match, P } from "ts-pattern";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";

const readErrorMessageFn = (error: unknown) =>
	match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise(String);

export namespace useEditorBuildSaveController {
	export interface Props {
		readonly artifact?: EditorProjectBuildSchema.Type;
	}

	export interface Output {
		readonly saveArtifactFn?: () => void;
		readonly saveError?: string;
		readonly savePending: boolean;
	}
}

/** Owns saving one exact admitted build artifact outside the Editor repository. */
export const useEditorBuildSaveController = ({
	artifact,
}: useEditorBuildSaveController.Props): useEditorBuildSaveController.Output => {
	const registry = use(RegistryContext);
	const exporter = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorBuildExport)),
	);
	const saveAtom = BuildCommandAtoms.save(artifact?.contentHash ?? "unbuilt");
	const saveResult = useAtomValue(saveAtom);
	const runSaveFn = useAtomSet(saveAtom);
	const saveError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveResult));
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			artifact,
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);

	return {
		saveArtifactFn:
			exporter === undefined
				? undefined
				: () => {
						if (
							!owner.active ||
							artifact === undefined ||
							registry.get(saveAtom).waiting
						)
							return;
						// Retirement rejects new requests; an admitted export keeps its exact bytes and settlement.
						runSaveFn(artifact);
					},
		saveError: readErrorMessageFn(saveError),
		savePending: saveResult.waiting,
	};
};
