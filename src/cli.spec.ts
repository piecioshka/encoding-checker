import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { run } from "./cli";

function capture() {
    let text = "";
    return {
        stream: {
            write(chunk: string) {
                text += chunk;
                return true;
            },
        },
        get text() {
            return text;
        },
    };
}

describe("CLI", () => {
    const tmpDir = path.join(__dirname, "..", "tmp");
    let cwd = "";

    beforeAll(() => {
        fs.mkdirSync(tmpDir, { recursive: true });
        cwd = fs.mkdtempSync(path.join(tmpDir, "cli-"));
        fs.mkdirSync(path.join(cwd, "nested"));
        fs.writeFileSync(path.join(cwd, "ascii.txt"), "plain ascii text\n");
        // Polish pangram in Windows-1250, kept as hex to keep this file ASCII.
        fs.writeFileSync(
            path.join(cwd, "nested", "cp1250.txt"),
            Buffer.from(
                "5a61bff3b3e62067ea9c6cb9206a619ff12e205063686eb9e620772074" +
                    "ea20b3f3649f206a65bf61206c7562206f9c6d20736b727a79f12066" +
                    "69672e0a",
                "hex"
            )
        );
    });

    afterAll(() => {
        fs.rmSync(cwd, { recursive: true, force: true });
    });

    async function cli(...args: string[]) {
        const stdout = capture();
        const stderr = capture();
        const code = await run(args, {
            cwd,
            stdout: stdout.stream,
            stderr: stderr.stream,
        });
        return { code, stdout: stdout.text, stderr: stderr.text };
    }

    it("should exit with 1 when files in other encodings are found", async () => {
        const { code, stdout } = await cli("-p", "**", "-i", "utf-8");
        expect(code).toBe(1);
        expect(stdout).toMatch(/^\[[\w-]+\] nested[\\/]cp1250\.txt\n$/);
    });

    it("should print paths relative to the current directory", async () => {
        const { stdout } = await cli("-p", "**");
        const lines = stdout.trim().split("\n").sort();
        expect(lines).toHaveLength(2);
        expect(lines[0]).toBe("[ascii] ascii.txt");
        expect(stdout).not.toContain(cwd);
    });

    it("should exit with 0 when --no-fail is passed", async () => {
        const { code, stdout } = await cli("-p", "**", "--no-fail");
        expect(code).toBe(0);
        expect(stdout).toContain("ascii.txt");
    });

    it("should exit with 0 when every file is ignored", async () => {
        const detected = (await cli("-p", "nested/*")).stdout.match(
            /^\[([\w-]+)\]/
        );
        const other = detected ? detected[1].toUpperCase() : "";
        const { code, stdout } = await cli(
            "-p",
            "**",
            "-i",
            `UTF8,${other}`
        );
        expect(stdout).toBe("");
        expect(code).toBe(0);
    });

    it("should exit with 0 and warn on stderr when nothing matches", async () => {
        const { code, stdout, stderr } = await cli("-p", "nope/*");
        expect(code).toBe(0);
        expect(stdout).toBe("");
        expect(stderr).toContain("nope/*");
    });

    it("should print help and exit with 0", async () => {
        const { code, stdout } = await cli("--help");
        expect(code).toBe(0);
        expect(stdout).toContain("--no-fail");
    });
});

describe("CLI with empty, binary and unknown files", () => {
    const tmpDir = path.join(__dirname, "..", "tmp");
    let cwd = "";

    beforeAll(() => {
        fs.mkdirSync(tmpDir, { recursive: true });
        cwd = fs.mkdtempSync(path.join(tmpDir, "cli-skip-"));
        fs.writeFileSync(path.join(cwd, ".gitkeep"), "");
        fs.writeFileSync(
            path.join(cwd, "pixel.png"),
            Buffer.from(
                "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489" +
                    "0000000d49444154789c63f8ffff3f0005fe02fea73581840000000049454e44ae426082",
                "hex"
            )
        );
        fs.writeFileSync(
            path.join(cwd, "utf8.txt"),
            Buffer.from("5a61c5bcc3b3c582c4870a", "hex")
        );
    });

    afterAll(() => {
        fs.rmSync(cwd, { recursive: true, force: true });
    });

    async function cli(...args: string[]) {
        const stdout = capture();
        const stderr = capture();
        const code = await run(args, {
            cwd,
            stdout: stdout.stream,
            stderr: stderr.stream,
        });
        return { code, stdout: stdout.text, stderr: stderr.text };
    }

    it("should pass the UTF-8 gate with an empty file and a PNG", async () => {
        const { code, stdout } = await cli("-p", "**", "-i", "utf-8");
        expect(stdout).toBe("");
        expect(code).toBe(0);
    });

    it("should list skipped files only in verbose mode", async () => {
        const { code, stdout } = await cli("-p", "**", "-i", "utf-8", "-v");
        expect(code).toBe(0);
        expect(stdout).toContain("Found items: 3");
        expect(stdout).toContain("[skipped: empty] .gitkeep");
        expect(stdout).toContain("[skipped: binary] pixel.png");
    });

    it("should check binary files with --binary", async () => {
        const { code, stdout } = await cli(
            "-p",
            "*.png",
            "-i",
            "utf-8",
            "--binary"
        );
        expect(stdout).toMatch(/^\[[\w-]+\] pixel\.png\n$/);
        expect(code).toBe(1);
    });

    it("should fail on a CP1250 file next to skipped files", async () => {
        const file = path.join(cwd, "cp1250.txt");
        fs.writeFileSync(file, Buffer.from("5a61bff3b3e60a", "hex"));
        try {
            const { code, stdout } = await cli("-p", "**", "-i", "utf-8");
            expect(stdout).toMatch(/^\[[\w-]+\] cp1250\.txt\n$/);
            expect(code).toBe(1);
        } finally {
            fs.unlinkSync(file);
        }
    });
});
