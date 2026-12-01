import { describe, it, expect, vi, afterAll } from "vitest";
import { verify } from "./index";
import { glob } from "glob";
import * as fs from "fs";
import * as path from "path";
import * as jschardet from "jschardet";

// Partial mock: keep the real `detect` implementation by default so most tests
// exercise actual encoding detection, while still allowing individual tests to
// override the return value. The mocked module is shared with the code under
// test, so overrides take effect there.
vi.mock("jschardet", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jschardet")>();
    return {
        ...actual,
        detect: vi.fn(actual.detect),
    };
});

describe("General", () => {
    it("should works with single file", () => {
        return verify("iso-8859-1", [__filename]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(1);
            expect(result[0].encoding).toEqual("ascii");
            expect(result[0].file).toEqual(__filename);
        });
    });

    it("should works with many files", () => {
        return glob("*")
            .then((files) => verify("", files))
            .then((result) => {
                expect(result).toEqual(expect.any(Array));
                expect(result.length).toBeGreaterThan(0);
                result.forEach(({ encoding }) => {
                    expect(["ascii", "utf-8"]).toContain(encoding);
                });
            });
    });

    it("should fail when put not valid params", () => {
        return verify("utf-8", ["."]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(0);
        });
    });

    it("should handle file read errors", () => {
        // Since isFile filters out non-existent files, we need to test actual read errors
        // We'll test this by creating a mock scenario in a different test
        const nonExistentFile = "/path/to/nonexistent/file.txt";
        return verify("utf-8", [nonExistentFile]).then((result) => {
            // Non-existent files are filtered out by isFile
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(0);
        });
    });

    it("should filter files matching the ignored encoding", () => {
        return verify("ascii", [__filename]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(0);
        });
    });

    it("should return files that don't match the ignored encoding", () => {
        return verify("iso-8859-1", [__filename]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(1);
            expect(result[0].encoding).toEqual("ascii");
        });
    });

    it("should handle empty file list", () => {
        return verify("utf-8", []).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(0);
        });
    });

    it("should handle mixed valid and invalid files", () => {
        const validFile = __filename;
        const invalidFile = "/path/to/nonexistent.txt";
        return verify("iso-8859-1", [validFile, invalidFile]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            // Invalid file is filtered out by isFile
            expect(result.length).toEqual(1);

            // One should be a valid file with encoding
            const validResult = result.find((r) => r.file === validFile);
            expect(validResult).toBeDefined();
            expect(validResult?.encoding).toEqual("ascii");
        });
    });

    it("should handle directories in the list by filtering them out", () => {
        const currentDir = __dirname;
        return verify("utf-8", [currentDir]).then((result) => {
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(0);
        });
    });

    it("should handle file with unknown encoding detection", async () => {
        // Create a temporary file with specific content that might result in unknown encoding
        const tmpFile = path.join(__dirname, "temp-test-file.bin");

        // Create a file with binary content that might be hard to detect
        const buffer = Buffer.from([0xff, 0xfe, 0x00, 0x00]);
        fs.writeFileSync(tmpFile, buffer);

        try {
            const result = await verify("utf-8", [tmpFile]);
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(1);
            expect(result[0].encoding).toBeDefined();
        } finally {
            // Clean up
            if (fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        }
    });

    it("should process multiple files concurrently", async () => {
        const files = await glob("*.js");
        const validFiles = files.filter((file) => {
            try {
                return fs.lstatSync(file).isFile();
            } catch (e) {
                return false;
            }
        });

        const result = await verify("iso-8859-1", validFiles);
        expect(result).toEqual(expect.any(Array));
        expect(result.length).toBeGreaterThan(0);

        result.forEach((item) => {
            expect(item).toHaveProperty("encoding");
            expect(item).toHaveProperty("file");
        });
    });

    it("should handle fs.readFile errors gracefully", async () => {
        // We need to actually trigger the error path in fetchCharset.
        // Create a test file, then make it unreadable.
        const tmpFile = path.join(__dirname, "unreadable-test.txt");
        fs.writeFileSync(tmpFile, "test content");

        try {
            // Change permissions to make it unreadable (works on Unix-like systems)
            if (process.platform !== "win32") {
                fs.chmodSync(tmpFile, 0o000);

                const result = await verify("utf-8", [tmpFile]);
                expect(result).toEqual(expect.any(Array));
                expect(result.length).toEqual(1);
                expect(result[0].error).toBeDefined();
            }
        } finally {
            // Clean up - restore permissions and delete
            try {
                if (process.platform !== "win32") {
                    fs.chmodSync(tmpFile, 0o644);
                }
                fs.unlinkSync(tmpFile);
            } catch (e) {
                // Ignore cleanup errors
            }
        }
    });

    it("should handle files with undetectable encoding", async () => {
        // Create a file with content that might result in no encoding detection.
        // Empty files or files with very little data might not be detected properly.
        const tmpFile = path.join(__dirname, "empty-test.txt");
        fs.writeFileSync(tmpFile, "");

        try {
            const result = await verify("utf-8", [tmpFile]);
            expect(result).toEqual(expect.any(Array));
            // Empty file might still get a result, just checking it doesn't crash
            expect(result.length).toBeLessThanOrEqual(1);
        } finally {
            // Clean up
            if (fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        }
    });

    it("should handle various file encodings correctly", async () => {
        // Test with current file which is ASCII/UTF-8
        const result = await verify("iso-8859-1", [__filename]);
        expect(result).toEqual(expect.any(Array));
        expect(result.length).toEqual(1);
        expect(result[0]).toHaveProperty("encoding");
        expect(result[0]).toHaveProperty("file");
        expect(result[0].file).toEqual(__filename);
    });

    it("should handle when jschardet returns null encoding", async () => {
        const tmpFile = path.join(__dirname, "mock-test.txt");
        fs.writeFileSync(tmpFile, "test");

        // Mock jschardet.detect to return null encoding for this single call.
        vi.mocked(jschardet.detect).mockReturnValueOnce({
            encoding: null,
            confidence: 0,
        });

        try {
            // Use a different ignore encoding so it shows up in results.
            const result = await verify("utf-8", [tmpFile]);
            expect(result).toEqual(expect.any(Array));
            // When encoding is null, it returns the plain string 'unknown'
            // (no ANSI color codes) and keeps it, because it doesn't match
            // the ignored encoding. Guards against re-introducing `.red` in
            // the library layer, which returned `undefined` without `colors`.
            expect(result.length).toEqual(1);
            expect(result[0].encoding).toBe("unknown");
        } finally {
            if (fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        }
    });

    it("should handle when jschardet returns undefined encoding", async () => {
        const tmpFile = path.join(__dirname, "mock-test2.txt");
        fs.writeFileSync(tmpFile, "test");

        // Mock jschardet.detect to return undefined encoding for this call.
        vi.mocked(jschardet.detect).mockReturnValueOnce({
            encoding: undefined,
            confidence: 0,
        });

        try {
            const result = await verify("utf-8", [tmpFile]);
            expect(result).toEqual(expect.any(Array));
            expect(result.length).toEqual(1);
        } finally {
            if (fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        }
    });
});

describe("Ignored encodings", () => {
    const tmpDir = path.join(__dirname, "..", "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    const fixtures = fs.mkdtempSync(path.join(tmpDir, "fixtures-"));

    afterAll(() => {
        fs.rmSync(fixtures, { recursive: true, force: true });
    });

    const asciiFile = path.join(fixtures, "ascii.txt");
    const utf8File = path.join(fixtures, "utf8.txt");
    const cp1250File = path.join(fixtures, "cp1250.txt");

    fs.writeFileSync(asciiFile, "plain ascii text\n");
    // The same Polish pangram in UTF-8 and in Windows-1250. Kept as hex so
    // this spec file stays pure ASCII (other tests detect its own encoding).
    fs.writeFileSync(
        utf8File,
        Buffer.from(
            "5a61c5bcc3b3c582c4872067c499c59b6cc485206a61c5bac5842e20" +
                "5063686ec485c48720772074c49920c582c3b364c5ba206a65c5bc61" +
                "206c7562206fc59b6d20736b727a79c584206669672e0a",
            "hex"
        )
    );
    fs.writeFileSync(
        cp1250File,
        Buffer.from(
            "5a61bff3b3e62067ea9c6cb9206a619ff12e205063686eb9e620772074" +
                "ea20b3f3649f206a65bf61206c7562206f9c6d20736b727a79f12066" +
                "69672e0a",
            "hex"
        )
    );

    const encodingOf = async (file: string) =>
        (await verify("", [file]))[0].encoding;

    it("should compare encodings case-insensitively", async () => {
        const encoding = await encodingOf(utf8File);
        expect(encoding).toBe("utf-8");
        expect(await verify("UTF-8", [utf8File])).toEqual([]);
    });

    it("should treat utf8 as an alias of utf-8", async () => {
        expect(await verify("utf8", [utf8File])).toEqual([]);
        expect(await verify("UTF8", [utf8File])).toEqual([]);
    });

    it("should treat ascii files as compatible with utf-8", async () => {
        expect(await encodingOf(asciiFile)).toBe("ascii");
        expect(await verify("utf-8", [asciiFile])).toEqual([]);
    });

    it("should not treat utf-8 files as compatible with ascii", async () => {
        const result = await verify("ascii", [asciiFile, utf8File]);
        expect(result.map(({ file }) => file)).toEqual([utf8File]);
    });

    it("should accept a comma-separated list", async () => {
        const cp1250Encoding = await encodingOf(cp1250File);
        expect(cp1250Encoding).not.toBe("utf-8");

        const all = [asciiFile, utf8File, cp1250File];
        expect(await verify(`utf-8, ${cp1250Encoding}`, all)).toEqual([]);

        const result = await verify("utf-8", all);
        expect(result.map(({ file }) => file)).toEqual([cp1250File]);
    });

    it("should accept an array of encodings", async () => {
        const cp1250Encoding = await encodingOf(cp1250File);
        const all = [asciiFile, utf8File, cp1250File];
        expect(await verify(["UTF-8", cp1250Encoding ?? ""], all)).toEqual(
            []
        );
    });

    it("should not filter anything when no encoding is given", async () => {
        const result = await verify("", [asciiFile, utf8File]);
        expect(result).toHaveLength(2);
    });
});

describe("Empty and binary files", () => {
    const tmpDir = path.join(__dirname, "..", "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    const fixtures = fs.mkdtempSync(path.join(tmpDir, "skip-"));

    afterAll(() => {
        fs.rmSync(fixtures, { recursive: true, force: true });
    });

    const emptyFile = path.join(fixtures, ".gitkeep");
    const pngFile = path.join(fixtures, "pixel.png");
    const utf16File = path.join(fixtures, "utf16.txt");
    const utf8File = path.join(fixtures, "utf8.txt");

    fs.writeFileSync(emptyFile, "");
    // A real 1x1 PNG: the signature and the IHDR chunk contain NUL bytes.
    fs.writeFileSync(
        pngFile,
        Buffer.from(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489" +
                "0000000d49444154789c63f8ffff3f0005fe02fea73581840000000049454e44ae426082",
            "hex"
        )
    );
    // UTF-16LE with a BOM: has NUL bytes, but it is text, not binary.
    fs.writeFileSync(utf16File, Buffer.from("fffe680069000a00", "hex"));
    fs.writeFileSync(utf8File, Buffer.from("5a61c5bcc3b3c582c4870a", "hex"));

    it("should skip empty files", async () => {
        expect(await verify("utf-8", [emptyFile])).toEqual([]);
        expect(await verify("", [emptyFile])).toEqual([]);
    });

    it("should skip binary files (NUL byte in the first 8000 bytes)", async () => {
        expect(await verify("utf-8", [pngFile])).toEqual([]);
    });

    it("should check binary files when includeBinary is set", async () => {
        const result = await verify("utf-8", [pngFile], {
            includeBinary: true,
        });
        expect(result).toHaveLength(1);
        expect(result[0].file).toBe(pngFile);
    });

    it("should not treat UTF-16 text with a BOM as binary", async () => {
        const result = await verify("utf-8", [utf16File]);
        expect(result).toEqual([{ file: utf16File, encoding: "utf-16le" }]);
    });

    it("should report skipped files through onSkip", async () => {
        const skipped: string[] = [];
        await verify("utf-8", [emptyFile, pngFile, utf8File], {
            onSkip: (file, reason) => skipped.push(`${reason}:${file}`),
        });
        expect(skipped.sort()).toEqual(
            [`binary:${pngFile}`, `empty:${emptyFile}`].sort()
        );
    });

    it("should still report utf-8 text files", async () => {
        expect(await verify("ascii", [utf8File])).toEqual([
            { file: utf8File, encoding: "utf-8" },
        ]);
    });
});

describe("Read errors", () => {
    it("should keep the file path in entries with an error", async () => {
        if (process.platform === "win32") return;
        const tmpDir = path.join(__dirname, "..", "tmp");
        fs.mkdirSync(tmpDir, { recursive: true });
        const file = path.join(tmpDir, "unreadable-path.txt");
        fs.writeFileSync(file, "x");
        fs.chmodSync(file, 0o000);
        try {
            const result = await verify("utf-8", [file]);
            expect(result).toHaveLength(1);
            expect(result[0].file).toBe(file);
            expect(result[0].error).toBeDefined();
        } finally {
            fs.chmodSync(file, 0o644);
            fs.unlinkSync(file);
        }
    });
});
