import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { DiagnosticsFilesAvailabilityAtom } from "~/diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import { openDiagnosticDirectoryFx } from "~/diagnostics/fx/openDiagnosticDirectoryFx";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Cause, Effect, Option } from "effect";
import { useAtom, useAtomValue } from "@effect/atom-react";
import type { PropsWithChildren } from "react";

import { Button } from "~/primitive/ui/Button";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { useModelContext } from "~/settings/ui/useModelContext";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";

// Registry-owned so an accepted open settles, and admits no second open, across Settings remounts.
const openDiagnosticsAtom = RendererCommandRuntime.fn((_: void) =>
	openDiagnosticDirectoryFx(),
).pipe(Atom.keepAlive);

const openUserDataAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		return yield* (yield* ApplicationUserData).openDirectoryFx;
	}),
).pipe(Atom.keepAlive);

/**
 * One platform-owned directory open action. Only its exact typed rejection stays under the row
 * until a retry; a defect fails the surface and pure interruption stays pending.
 */
const SettingsOpenDirectory = ({
	dataUi,
	title,
	label,
	failure,
	openAtom,
}: {
	readonly dataUi: string;
	readonly title: string;
	readonly label: string;
	readonly failure: string;
	readonly openAtom: Atom.AtomResultFn<void, void, unknown>;
}) => {
	const { translate } = useGameTranslation();
	const { blocked } = useModelContext();
	const [result, openFn] = useAtom(openAtom);
	const pending =
		result.waiting || (AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause));
	let error: unknown;
	if (AsyncResult.isFailure(result) && !pending) {
		const rejection = readExactCauseFailureFn(result.cause);
		if (Option.isNone(rejection)) throw result.cause;
		error = rejection.value;
	}
	return (
		<>
			<div
				className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
				data-ui={dataUi}
			>
				<span className="text-sm font-semibold text-foreground">{translate(title)}</span>
				<Button
					data-action={`open ${title.toLowerCase()}`}
					className="shrink-0"
					cursorIntent={pending ? "progress" : undefined}
					disabled={blocked || pending}
					onClick={() => openFn()}
				>
					{translate(label)}
				</Button>
			</div>
			{error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					{translate(failure)} {error instanceof Error ? error.message : String(error)}
				</p>
			)}
		</>
	);
};

/**
 * Native development controls shared by routed and in-game Settings after host admission; an
 * application adds its own data controls as children.
 */
export const SettingsDev = ({ children }: PropsWithChildren) => {
	const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
	const canOpenDiagnostics =
		AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canOpen;
	const canManageUserData = Option.isSome(
		RendererRuntime.runSync(Effect.serviceOption(ApplicationUserData)),
	);
	return (
		<section
			className="grid gap-3"
			data-ui="SettingsDev"
		>
			{canOpenDiagnostics ? (
				<SettingsOpenDirectory
					dataUi="SettingsDiagnostics"
					title="Diagnostics"
					label="Open logs"
					failure="Diagnostics failed:"
					openAtom={openDiagnosticsAtom}
				/>
			) : null}
			{canManageUserData ? (
				<>
					<SettingsOpenDirectory
						dataUi="SettingsUserData"
						title="Application data"
						label="Open data folder"
						failure="Opening data folder failed:"
						openAtom={openUserDataAtom}
					/>
					{children}
				</>
			) : null}
		</section>
	);
};
