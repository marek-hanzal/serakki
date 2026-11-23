export namespace readResourceFileVersionFn {
	export interface Props {
		readonly size: number;
		readonly dev: bigint;
		readonly ino: bigint;
		readonly mtimeMs: number;
		readonly birthtimeMs: number;
	}
}

/** File metadata invalidates renderer URLs without reading or hashing visual resource contents. */
export const readResourceFileVersionFn = ({
	size,
	dev,
	ino,
	mtimeMs,
	birthtimeMs,
}: readResourceFileVersionFn.Props): string => `${size}:${mtimeMs}:${birthtimeMs}:${dev}:${ino}`;
