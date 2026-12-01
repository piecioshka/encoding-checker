import * as fs from "fs";
import * as jschardet from "jschardet";

export interface EncodingResult {
    file?: string;
    encoding?: string;
    error?: NodeJS.ErrnoException;
}

function fetchCharset(file: string): Promise<EncodingResult> {
    return new Promise<EncodingResult>((resolve) => {
        fs.readFile(file, (error, data) => {
            if (error) {
                return resolve({
                    error: error,
                });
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
 */
export async function verify(
    ignoreEncoding: string | string[],
    matches: string[]
): Promise<EncodingResult[]> {
    const files = matches.filter(isFile);
    const ignored = parseEncodings(ignoreEncoding);

    const charset = await Promise.all(files.map(fetchCharset));

    return charset.filter(({ encoding }) => {
        return encoding === undefined || !isIgnored(encoding, ignored);
    });
}
