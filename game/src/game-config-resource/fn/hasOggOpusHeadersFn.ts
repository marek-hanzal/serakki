const OggCapturePattern = new TextEncoder().encode("OggS");
const OpusIdentification = new TextEncoder().encode("OpusHead");
const OpusComments = new TextEncoder().encode("OpusTags");
const requiredOpusHeaders = [
	{
		prefix: OpusIdentification,
		minimumLength: 19,
	},
	{
		prefix: OpusComments,
		minimumLength: 16,
	},
] as const;
const OggCrcPolynomial = 0x04c11db7;

const startsWithFn = (source: Uint8Array, expected: Uint8Array, offset = 0) =>
	expected.every((byte, index) => source[offset + index] === byte);

const readOggCrcFn = (source: Uint8Array, start: number, end: number) => {
	let checksum = 0;
	for (let offset = start; offset < end; offset += 1) {
		const byte = offset >= start + 22 && offset < start + 26 ? 0 : source[offset]!;
		checksum ^= byte << 24;
		for (let bit = 0; bit < 8; bit += 1)
			checksum =
				(checksum & 0x80000000) === 0
					? (checksum << 1) >>> 0
					: ((checksum << 1) ^ OggCrcPolynomial) >>> 0;
	}
	return checksum >>> 0;
};

/** Admits bounded Ogg/Opus headers and one complete audio packet on either host. */
export const hasOggOpusHeadersFn = (bytes: Uint8Array) => {
	const source = bytes.subarray(0, 256 * 1024);
	const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
	let offset = 0;
	let packetIndex = 0;
	let packetLength = 0;
	let packetPrefix = new Uint8Array(8);
	let packetPrefixLength = 0;
	while (offset + 27 <= source.length) {
		// biome-ignore-start lint/plugin/review-long-condition: The signature, version, and first-page marker jointly validate one Ogg page header.
		if (
			!startsWithFn(source, OggCapturePattern, offset) ||
			source[offset + 4] !== 0 ||
			(offset === 0 && (source[offset + 5]! & 0x02) === 0)
		)
			return false;
		// biome-ignore-end lint/plugin/review-long-condition: Ogg page header admission ends here.
		const segmentCount = source[offset + 26]!;
		const segmentTableOffset = offset + 27;
		const bodyOffset = segmentTableOffset + segmentCount;
		if (bodyOffset > source.length) return false;
		let bodyLength = 0;
		for (let index = 0; index < segmentCount; index += 1)
			bodyLength += source[segmentTableOffset + index]!;
		const pageEnd = bodyOffset + bodyLength;
		if (
			pageEnd > source.length ||
			view.getUint32(offset + 22, true) !== readOggCrcFn(source, offset, pageEnd)
		)
			return false;
		let bodyCursor = bodyOffset;
		for (let index = 0; index < segmentCount; index += 1) {
			const segmentLength = source[segmentTableOffset + index]!;
			if (bodyCursor + segmentLength > source.length) return false;
			const prefixBytes = Math.min(8 - packetPrefixLength, segmentLength);
			if (prefixBytes > 0) {
				packetPrefix.set(
					source.subarray(bodyCursor, bodyCursor + prefixBytes),
					packetPrefixLength,
				);
				packetPrefixLength += prefixBytes;
			}
			packetLength += segmentLength;
			bodyCursor += segmentLength;
			if (segmentLength === 255) continue;
			const requiredHeader = requiredOpusHeaders[packetIndex];
			if (
				requiredHeader !== undefined &&
				(packetLength < requiredHeader.minimumLength ||
					!startsWithFn(packetPrefix, requiredHeader.prefix))
			)
				return false;
			if (packetIndex >= 2) return packetLength > 0;
			packetIndex += 1;
			packetLength = 0;
			packetPrefix = new Uint8Array(8);
			packetPrefixLength = 0;
		}
		offset = bodyCursor;
	}
	return false;
};
