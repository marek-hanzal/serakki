// long-file: 355 lines; one Node filesystem write capability: lock acquisition, nested held-lock reentry and the lock-guarded replace/remove file ops share one held-lock reference and canonical lock paths.
import {
	Cause,
	Context,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Option,
	Path,
	Result,
} from "effect";
import { lock as acquireLock } from "proper-lockfile";
import { isMatching, match, P } from "ts-pattern";

import { FilesystemWriteError } from "../error/FilesystemWriteError";
import type { FilesystemWrite } from "../service/FilesystemWrite";
import { prepareFilesystemWriteTargetFx } from "./prepareFilesystemWriteTargetFx";

interface FilesystemWritePaths {
	readonly lock: string;
	readonly parent: string;
}

interface FilesystemLock {
	readonly releaseFn: () => Promise<void>;
	readonly compromised: Deferred.Deferred<never, FilesystemWriteError>;
}

interface HeldFilesystemLock {
	readonly fiberId: number;
	readonly owner: FilesystemLock;
}

const HeldFilesystemWriteLocks = Context.Reference<ReadonlyMap<string, HeldFilesystemLock>>(
	"Serakki/FilesystemWrite/HeldLocks",
	{
		defaultValue: () => new Map(),
	},
);

const lockErrorFn = (lock: string, message: string, cause: unknown) =>
	new FilesystemWriteError({
		operation: "lock",
		message: `Filesystem write lock ${lock} ${message}.`,
		cause,
	});

const isAlreadyReleasedFn = (cause: unknown) =>
	isMatching(
		{
			code: "ERELEASED",
		},
		cause,
	);

const failInternalFx = (
	operation: FilesystemWriteError["operation"],
	cause: Cause.Cause<unknown>,
	message = `Filesystem write operation ${operation} failed.`,
) => {
	return match(cause.reasons)
		.with(
			[
				P.select({
					_tag: "Fail",
				}),
			],
			(failure) =>
				Effect.fail(
					failure.error instanceof FilesystemWriteError
						? failure.error
						: new FilesystemWriteError({
								operation,
								message,
								cause: failure.error,
							}),
				),
		)
		.otherwise(() => {
			const error = Cause.findError(cause);
			// Mixed failures stay fatal so a typed handler cannot discard sibling reasons.
			return Result.isFailure(error) ? Effect.failCause(error.failure) : Effect.die(cause);
		});
};

const acquireFx = Effect.fn("acquireFilesystemWriteLockFx")(function* (lock: string) {
	const compromised = yield* Deferred.make<never, FilesystemWriteError>();
	return yield* Effect.tryPromise({
		try: () =>
			acquireLock(lock, {
				lockfilePath: lock,
				onCompromised: (cause) => {
					// Heartbeats run after acquisition; complete the owner signal without a new runtime.
					Deferred.doneUnsafe(
						compromised,
						Effect.fail(lockErrorFn(lock, "was compromised", cause)),
					);
				},
				realpath: false,
				retries: {
					factor: 1,
					maxTimeout: 500,
					minTimeout: 500,
					retries: 10,
				},
				stale: 3_000,
				update: 1_000,
			}).then((releaseFn) => ({
				releaseFn,
				compromised,
			})),
		catch: (cause) => lockErrorFn(lock, "could not be acquired", cause),
	});
});

const assertLockHeldFx = (owner: FilesystemLock) =>
	Deferred.poll(owner.compromised).pipe(Effect.flatMap(Option.getOrElse(() => Effect.void)));

const releaseFx = (lock: string, owner: FilesystemLock) =>
	Effect.tryPromise({
		try: () =>
			owner.releaseFn().catch((cause: unknown) => {
				if (!isAlreadyReleasedFn(cause)) throw cause;
			}),
		catch: (cause) => lockErrorFn(lock, "could not be released", cause),
	});

const withFilesystemLockFx = <Value, Failure, Requirements>(
	lock: string,
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.gen(function* () {
		const held = yield* HeldFilesystemWriteLocks;
		const parentFiberId = yield* Effect.fiberId;
		return yield* Effect.acquireUseRelease(
			acquireFx(lock),
			(owner) =>
				Effect.uninterruptibleMask((restoreFx) =>
					Effect.gen(function* () {
						const work = yield* Effect.gen(function* () {
							const fiberId = yield* Effect.fiberId;
							const nested = new Map(held);
							// This joined child continues the parent's locks; unrelated forks do not.
							for (const [heldLock, entry] of held) {
								if (entry.fiberId === parentFiberId)
									nested.set(heldLock, {
										...entry,
										fiberId,
									});
							}
							nested.set(lock, {
								fiberId,
								owner,
							});
							yield* assertLockHeldFx(owner);
							return yield* effect.pipe(
								Effect.provideService(HeldFilesystemWriteLocks, nested),
							);
						}).pipe(Effect.forkChild);
						// Race only waiters: the lock owner must retain the work's final exit, including cleanup.
						const winner = yield* restoreFx(
							Effect.raceFirst(Fiber.await(work), Deferred.await(owner.compromised)),
						).pipe(Effect.exit);
						yield* Fiber.interrupt(work);
						const settled = yield* Fiber.await(work);
						if (Exit.isSuccess(winner)) return yield* winner.value;
						if (Exit.isSuccess(settled)) return yield* Effect.failCause(winner.cause);
						// Only our own cancellation is control flow; independent cleanup reasons survive.
						const cleanup = settled.cause.reasons.filter(
							(reason) =>
								!Cause.isInterruptReason(reason) ||
								reason.fiberId !== parentFiberId,
						);
						return yield* cleanup.length === 0
							? Effect.failCause(winner.cause)
							: failInternalFx(
									"lock",
									Cause.combine(winner.cause, Cause.fromReasons(cleanup)),
								);
					}),
				).pipe(Effect.tap(() => assertLockHeldFx(owner))),
			// Work and its cleanup settle before releasing, including masked accepted writes.
			(owner, exit) =>
				releaseFx(lock, owner).pipe(
					Effect.andThen(Exit.isSuccess(exit) ? assertLockHeldFx(owner) : Effect.void),
				),
		);
	});

/** Canonicalizes one explicit lock below its real parent directory. */
const readFilesystemWritePathsFx = Effect.fn("readFilesystemWritePathsFx")(function* (
	requestedLock: string,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const requestedParent = path.dirname(path.resolve(requestedLock));
	yield* fileSystem.makeDirectory(requestedParent, {
		recursive: true,
	});
	const parent = yield* fileSystem.realPath(requestedParent);
	const lock = path.join(parent, path.basename(requestedLock));
	return {
		lock,
		parent,
	} satisfies FilesystemWritePaths;
});

/** Removes one exact owned regular file without recursive deletion. */
const removeFileFx = Effect.fn("removeFileFx")(function* ({
	paths,
	props,
}: {
	readonly paths: FilesystemWritePaths;
	readonly props: Parameters<FilesystemWrite["removeFileFx"]>[0];
}) {
	const path = yield* Path.Path;
	const prepared = yield* prepareFilesystemWriteTargetFx({
		operation: "remove-file",
		root: paths.parent,
		requestedRoot: path.dirname(path.resolve(props.lock)),
		target: props.target,
	});
	if (prepared.target === paths.lock)
		return yield* Effect.fail(
			new FilesystemWriteError({
				operation: "remove-file",
				message: `Filesystem write target ${prepared.target} is the active lock.`,
			}),
		);
	yield* (yield* FileSystem.FileSystem).remove(prepared.target, {
		force: true,
	});
});

/** Replaces one exact owned file under its caller-provided lock. */
const replaceFileFx = Effect.fn("replaceFileFx")(function* ({
	paths,
	props,
}: {
	readonly paths: FilesystemWritePaths;
	readonly props: Parameters<FilesystemWrite["replaceFileFx"]>[0];
}) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const requestedRoot = path.dirname(path.resolve(props.lock));
	const prepared = yield* prepareFilesystemWriteTargetFx({
		operation: "replace-file",
		root: paths.parent,
		requestedRoot,
		target: props.target,
	});
	if (prepared.target === paths.lock)
		return yield* Effect.fail(
			new FilesystemWriteError({
				operation: "replace-file",
				message: `Filesystem write target ${prepared.target} is the active lock.`,
			}),
		);
	const writeFx = (target: string) =>
		props.source === undefined
			? fileSystem.writeFile(target, props.bytes)
			: fileSystem.copyFile(props.source, target);
	const publishFx = props.atomic
		? Effect.scoped(
				Effect.gen(function* () {
					const directory = yield* fileSystem.makeTempDirectoryScoped({
						directory: path.dirname(prepared.target),
						prefix: ".serakki-write-",
					});
					const temporary = path.join(directory, "body");
					// Let native writes settle before the staging scope can remove their files.
					yield* Effect.uninterruptible(writeFx(temporary));
					yield* Effect.uninterruptible(fileSystem.rename(temporary, prepared.target));
				}),
			)
		: writeFx(prepared.target);
	return yield* publishFx.pipe(
		Effect.catchCause((cause) =>
			failInternalFx("replace-file", cause, "The filesystem file replacement failed."),
		),
	);
});

/** Creates the Node-only canonical lock and exact single-file write capability. */
export const createFilesystemWriteFx = Effect.fn("createFilesystemWriteFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const provideFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
		);
	const underLockFx = <Value, Failure, Requirements>(
		paths: FilesystemWritePaths,
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		Effect.gen(function* () {
			const held = yield* HeldFilesystemWriteLocks;
			const fiberId = yield* Effect.fiberId;
			const nested = held.get(paths.lock);
			if (nested?.fiberId === fiberId) {
				yield* assertLockHeldFx(nested.owner);
				return yield* effect.pipe(Effect.tap(() => assertLockHeldFx(nested.owner)));
			}
			return yield* withFilesystemLockFx(paths.lock, effect);
		});
	const withLockFx: FilesystemWrite["withLockFx"] = (lock, effect) =>
		provideFx(
			readFilesystemWritePathsFx(lock).pipe(
				Effect.catchCause((cause) => failInternalFx("lock", cause)),
				Effect.flatMap((paths) => underLockFx(paths, effect)),
			),
		);
	const replaceLockedFileFx: FilesystemWrite["replaceFileFx"] = (props) =>
		provideFx(
			readFilesystemWritePathsFx(props.lock).pipe(
				Effect.catchCause((cause) => failInternalFx("replace-file", cause)),
				Effect.flatMap((paths) =>
					underLockFx(
						paths,
						replaceFileFx({
							paths,
							props,
						}).pipe(
							Effect.catchCause((cause) => failInternalFx("replace-file", cause)),
						),
					),
				),
			),
		);
	const removeLockedFileFx: FilesystemWrite["removeFileFx"] = (props) =>
		provideFx(
			readFilesystemWritePathsFx(props.lock).pipe(
				Effect.catchCause((cause) => failInternalFx("remove-file", cause)),
				Effect.flatMap((paths) =>
					underLockFx(
						paths,
						removeFileFx({
							paths,
							props,
						}).pipe(Effect.catchCause((cause) => failInternalFx("remove-file", cause))),
					),
				),
			),
		);
	return {
		withLockFx,
		removeFileFx: removeLockedFileFx,
		replaceFileFx: replaceLockedFileFx,
	} satisfies FilesystemWrite;
});
