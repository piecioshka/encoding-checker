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
