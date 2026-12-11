import { inflateRawSync } from "node:zlib";

import { ApiError } from "../http/api-error";

const MAX_ARCHIVE_ENTRIES = 256;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;

function invalidArchive(): never {
  throw new ApiError(422, "INVALID_WORKBOOK", "Excel dosyasının arşiv biçimi geçersiz veya desteklenmiyor.");
}

function archiveTooLarge(): never {
  throw new ApiError(413, "WORKBOOK_TOO_LARGE", "Excel dosyasının açılmış içeriği izin verilen boyutu aşıyor.");
}

function checkExtraFields(view: DataView, start: number, length: number) {
  const end = start + length;
  for (let offset = start; offset < end;) {
    if (offset + 4 > end || view.getUint16(offset, true) === 1) invalidArchive();
    offset += 4 + view.getUint16(offset + 2, true);
    if (offset > end) invalidArchive();
  }
}

export function checkXlsxArchive(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  let end = bytes.byteLength - 4;
  const minimumOffset = Math.max(0, bytes.byteLength - 22 - 0xffff);
  while (end >= minimumOffset && view.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < minimumOffset || end + 22 > bytes.byteLength) invalidArchive();

  const entries = view.getUint16(end + 10, true);
  const directorySize = view.getUint32(end + 12, true);
  const directoryOffset = view.getUint32(end + 16, true);
  if (
    view.getUint32(end + 4, true) !== 0 ||
    view.getUint16(end + 8, true) !== entries ||
    directoryOffset + directorySize !== end ||
    end + 22 + view.getUint16(end + 20, true) !== bytes.byteLength
  ) invalidArchive();
  if (entries > MAX_ARCHIVE_ENTRIES) archiveTooLarge();

  let expandedBytes = 0;
  let entryOffset = directoryOffset;
  for (let index = 0; index < entries; index++) {
    if (entryOffset + 46 > end || view.getUint32(entryOffset, true) !== DIRECTORY_ENTRY) invalidArchive();

    const method = view.getUint16(entryOffset + 10, true);
    const compressedSize = view.getUint32(entryOffset + 20, true);
    const expandedSize = view.getUint32(entryOffset + 24, true);
    const nameSize = view.getUint16(entryOffset + 28, true);
    const extraSize = view.getUint16(entryOffset + 30, true);
    const commentSize = view.getUint16(entryOffset + 32, true);
    const localOffset = view.getUint32(entryOffset + 42, true);
    const nextEntry = entryOffset + 46 + nameSize + extraSize + commentSize;

    if (
      nextEntry > end || localOffset + 30 > directoryOffset ||
      view.getUint32(localOffset, true) !== LOCAL_HEADER ||
      (method !== 0 && method !== 8) || view.getUint16(localOffset + 8, true) !== method
    ) invalidArchive();
    checkExtraFields(view, entryOffset + 46 + nameSize, extraSize);

    const flags = view.getUint16(localOffset + 6, true);
    const localCompressedSize = view.getUint32(localOffset + 18, true);
    const localExpandedSize = view.getUint32(localOffset + 22, true);
    const localExtraSize = view.getUint16(localOffset + 28, true);
    const localExtraOffset = localOffset + 30 + view.getUint16(localOffset + 26, true);
    const dataOffset = localExtraOffset + localExtraSize;
    const descriptor = (flags & 8) !== 0;

    if (
      (flags & 0x2041) !== 0 || dataOffset + compressedSize > directoryOffset ||
      (localCompressedSize !== compressedSize && (!descriptor || localCompressedSize !== 0)) ||
      (localExpandedSize !== expandedSize && (!descriptor || localExpandedSize !== 0))
    ) invalidArchive();
    checkExtraFields(view, localExtraOffset, localExtraSize);

    expandedBytes += expandedSize;
    if (expandedBytes > MAX_EXPANDED_BYTES) archiveTooLarge();
    if (method === 0) {
      if (compressedSize !== expandedSize) invalidArchive();
    } else {
      const compressed = new Uint8Array(bytes, dataOffset, compressedSize);
      let expanded: Buffer;
      try {
        expanded = inflateRawSync(compressed, { maxOutputLength: Math.max(1, expandedSize) });
      } catch {
        invalidArchive();
      }
      if (expanded.length !== expandedSize) invalidArchive();
    }
    entryOffset = nextEntry;
  }
  if (entryOffset !== end) invalidArchive();
}
