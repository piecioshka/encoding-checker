import * as path from "path";
import { styleText } from "util";
import minimist from "minimist";
import { glob } from "glob";
import { verify, SkipReason } from "./index";

type Format = Parameters<typeof styleText>[0];

interface Output {
    write(chunk: string): unknown;
    isTTY?: boolean;
    hasColors?: () => boolean;
}

export interface RunOptions {
    cwd?: string;
    stdout?: Output;
    stderr?: Output;
}

const HELP = [
    "Usage: encoding-checker [-p pattern] [-i encodings] [-v] [--binary] [--no-fail]",
    "",
    "Options:",
    "  --help                 Show help                                     [boolean]",
    "  --version              Show version number                           [boolean]",
    '  --pattern, -p, -d      Glob pattern of files to check        [default: "*"]',
    "  --ignore-encoding, -i  Expected encodings, comma-separated    [default: \"\"]",
    "  --verbose, -v          Print the number of matched files and the skipped",
    "                         (empty and binary) files             [default: false]",
    "  --binary               Check binary files too (skipped by default)  [boolean]",
    "  --no-fail              Exit with 0 even when files are listed       [boolean]",
    "",
    "Exit codes:",
    "  0  no file in an unexpected encoding (or --no-fail, or nothing matched)",
    "  1  some files have an unexpected encoding (including [unknown]), or a file",
    "     could not be read",
    "",
    "Empty files are always skipped. Binary files (a NUL byte in the first 8000",
    "bytes, like git) are skipped unless --binary is passed.",
].join("\n");

function paint(stream: Output, format: Format, text: string): string {
    // Node 20 ignores styleText options, so check the stream here: color
    // only a terminal that supports it (respects NO_COLOR and FORCE_COLOR).
    const colors =
        stream.isTTY === true &&
        typeof stream.hasColors === "function" &&
        stream.hasColors();
    return colors ? styleText(format, text, { validateStream: false }) : text;
}

function parseArgs(args: string[]) {
    return minimist(args, {
        string: ["pattern", "ignore-encoding"],
        boolean: ["verbose", "help", "version", "fail", "binary"],
        alias: {
            p: ["pattern", "d"],
            i: "ignore-encoding",
            v: "verbose",
        },
        default: {
            pattern: "*",
            "ignore-encoding": "",
            fail: true,
            binary: false,
        },
    });
}

export async function run(
    args: string[],
    options: RunOptions = {}
): Promise<number> {
    const cwd = options.cwd ?? process.cwd();
    const stdout = options.stdout ?? process.stdout;
    const stderr = options.stderr ?? process.stderr;
    const argv = parseArgs(args);

    if (argv.help) {
        stdout.write(`${HELP}\n`);
        return 0;
    }

    if (argv.version) {
        stdout.write(`${require("../package.json").version}\n`);
        return 0;
    }

    const files = await glob(argv.pattern, {
        cwd,
        absolute: true,
        nodir: true,
        dot: true,
        ignore: [".git/**", "node_modules/**"],
    });

    if (argv.verbose) {
        const summary = `Found items: ${files.length}`;
        stdout.write(paint(stdout, "gray", summary) + "\n");
    }

    if (files.length === 0) {
        stderr.write(`No files match the pattern "${argv.pattern}"\n`);
        return 0;
    }

    const relativeTo = (file: string) => path.relative(cwd, file) || file;
    const skipped: Array<{ file: string; reason: SkipReason }> = [];
    const status = await verify(argv["ignore-encoding"], files, {
        includeBinary: argv.binary,
        onSkip: (file, reason) => skipped.push({ file, reason }),
    });
    let exitCode = 0;

    if (argv.verbose) {
        skipped.forEach(({ file, reason }) => {
            const line = `[skipped: ${reason}] ${relativeTo(file)}`;
            stdout.write(paint(stdout, "gray", line) + "\n");
        });
    }

    status.forEach(({ encoding, file, error }) => {
        if (error || !file || !encoding) {
            const message = error?.message || "unexpected error";
            stderr.write(paint(stderr, "red", message) + "\n");
            exitCode = 1;
            return;
        }

        const label =
            encoding === "unknown" ? paint(stdout, "red", encoding) : encoding;
        const relative = relativeTo(file);
        stdout.write(`[${label}] ${paint(stdout, "blue", relative)}\n`);

        if (argv.fail) {
            exitCode = 1;
        }
    });

    return exitCode;
}

export function main(): void {
    run(process.argv.slice(2))
        .then((code) => {
            process.exitCode = code;
        })
        .catch((error: Error) => {
            process.stderr.write(
                paint(process.stderr, "red", error.message) + "\n"
            );
            process.exitCode = 1;
        });
}
