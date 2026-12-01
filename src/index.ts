import * as fs from "fs";
import * as jschardet from "jschardet";

export interface EncodingResult {
    file?: string;
    encoding?: string;
    error?: NodeJS.ErrnoException;
}

export type SkipReason = "empty" | "binary";

export interface VerifyOptions {
    /** Check binary files too instead of skipping them (default: false). */
    includeBinary?: boolean;
    /** Called for every file skipped because it is empty or binary. */
    onSkip?: (file: string, reason: SkipReason) => void;
}

// Same heuristic as git: a NUL byte in the first 8000 bytes means binary.
const BINARY_SNIFF_LENGTH = 8000;

// Byte order marks of UTF-16 and UTF-32: such files contain NUL bytes, but
// they are text and their encoding is exactly what this tool should report.
const UNICODE_BOMS = [
    Buffer.from([0x00, 0x00, 0xfe, 0xff]),
    Buffer.from([0xff, 0xfe]),
    Buffer.from([0xfe, 0xff]),
];

export function isBinary(data: Buffer): boolean {
    if (UNICODE_BOMS.some((bom) => data.subarray(0, bom.length).equals(bom))) {
        return false;
    }
    return data.subarray(0, BINARY_SNIFF_LENGTH).includes(0x00);
}

type Detection = EncodingResult | { file: string; skipped: SkipReason };

function fetchCharset(file: string, includeBinary: boolean): Promise<Detection> {
    return new Promise<Detection>((resolve) => {
        fs.readFile(file, (error, data) => {
            if (error) {
                return resolve({ file, error });
            }

            if (data.length === 0) {
                return resolve({ file, skipped: "empty" });
            }

            if (!includeBinary && isBinary(data)) {
                return resolve({ file, skipped: "binary" });
            }

            const result = jschardet.detect(data);
            const encoding = result.encoding
                ? result.encoding.toLowerCase()
                : "unknown";

            resolve({
                file: file,
                encoding: encoding,
            });
        });
    });
}

function isFile(path: string): boolean {
    try {
        return fs.lstatSync(path).isFile();
    } catch (error) {
        return false;
    }
}

// Alternative spellings mapped to the names reported by `jschardet`.
const ALIASES: Record<string, string> = {
    utf8: "utf-8",
    "us-ascii": "ascii",
    latin1: "iso-8859-1",
};

// Encodings that are subsets of another one: a file detected as the key is
// also valid in every listed encoding (ASCII bytes are valid UTF-8).
const SUBSETS: Record<string, string[]> = {
    ascii: ["utf-8"],
};

export function normalizeEncoding(name: string): string {
    const lowered = name.trim().toLowerCase();
    return ALIASES[lowered] ?? lowered;
}

export function parseEncodings(encodings: string | string[]): string[] {
    const list = Array.isArray(encodings) ? encodings : [encodings];
    return list
        .flatMap((item) => item.split(","))
        .map(normalizeEncoding)
        .filter((item) => item !== "");
}

export function isIgnored(encoding: string, ignored: string[]): boolean {
    const detected = normalizeEncoding(encoding);
    const compatible = [detected, ...(SUBSETS[detected] ?? [])];
    return compatible.some((item) => ignored.includes(item));
}

/**
 * Detects the encoding of every file in `matches` and returns the ones whose
 * encoding is not listed in `ignoreEncoding`. The list may be an array or a
 * comma-separated string; names are compared case-insensitively, with aliases
 * (`utf8` = `utf-8`) and ASCII files accepted as UTF-8.
 *
 * Empty files have no encoding and are always skipped. Binary files (a NUL
 * byte in the first 8000 bytes, without a UTF-16/32 BOM) are skipped unless
 * `options.includeBinary` is set. Skipped files are not returned; use
 * `options.onSkip` to see them. Files that can't be read are returned with
 * `file` and `error`.
 */
export async function verify(
    ignoreEncoding: string | string[],
    matches: string[],
    options: VerifyOptions = {}
): Promise<EncodingResult[]> {
    const files = matches.filter(isFile);
    const ignored = parseEncodings(ignoreEncoding);
    const includeBinary = options.includeBinary === true;

    const detections = await Promise.all(
        files.map((file) => fetchCharset(file, includeBinary))
    );

    const results: EncodingResult[] = [];
    detections.forEach((detection) => {
        if ("skipped" in detection) {
            options.onSkip?.(detection.file, detection.skipped);
            return;
        }
        const { encoding } = detection;
        if (encoding === undefined || !isIgnored(encoding, ignored)) {
            results.push(detection);
        }
    });
    return results;
}
