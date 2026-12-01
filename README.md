# encoding-checker

[![cli-available](https://badgen.net/static/cli/available/?icon=terminal)](#cli)
[![node version](https://img.shields.io/node/v/encoding-checker.svg)](https://www.npmjs.com/package/encoding-checker)
[![npm version](https://badge.fury.io/js/encoding-checker.svg)](https://badge.fury.io/js/encoding-checker)
[![downloads count](https://img.shields.io/npm/dt/encoding-checker.svg)](https://www.npmjs.com/package/encoding-checker)
[![size](https://packagephobia.com/badge?p=encoding-checker)](https://packagephobia.com/result?p=encoding-checker)
[![license](https://img.shields.io/npm/l/encoding-checker.svg)](https://piecioshka.mit-license.org)
[![github-ci](https://github.com/piecioshka/encoding-checker/actions/workflows/ci.yml/badge.svg)](https://github.com/piecioshka/encoding-checker/actions/workflows/ci.yml)
![typescript](https://img.shields.io/badge/built%20with-TypeScript-3178c6.svg)

🔨 Tool to investigate files with different encoding than passed

![](demo/encoding-checker.gif)

## Usage

Installation:

```bash
npm install -g encoding-checker
```

```text
Usage: encoding-checker [-p pattern] [-i encodings] [-v] [--no-fail]

Options:
  --help                 Show help                                     [boolean]
  --version              Show version number                           [boolean]
  --pattern, -p, -d      Glob pattern of files to check        [default: "*"]
  --ignore-encoding, -i  Expected encodings, comma-separated    [default: ""]
  --verbose, -v          Print the number of matched files    [default: false]
  --no-fail              Exit with 0 even when files are listed       [boolean]
```

The tool lists every matched file whose encoding is not one of the encodings passed in `-i`. Paths are printed relative to the current directory.

How `-i` matches encodings:

- names are case-insensitive (`UTF-8` = `utf-8`),
- aliases are accepted: `utf8` = `utf-8`, `us-ascii` = `ascii`, `latin1` = `iso-8859-1`,
- `ascii` files are accepted by `-i utf-8`, because ASCII is a subset of UTF-8 (the opposite is not true: `-i ascii` still lists UTF-8 files with non-ASCII characters),
- several encodings are separated with a comma: `-i "utf-8,windows-1250"`.

## Exit codes

| Code | Meaning                                                                                       |
| ---- | --------------------------------------------------------------------------------------------- |
| `0`  | No file in an unexpected encoding, `--no-fail` was passed, or the pattern matched no files    |
| `1`  | At least one file has an unexpected encoding (without `--no-fail`), or a file can't be read   |

When the pattern matches no files, a message is printed to stderr and the exit code stays `0`.

## Examples

### ➡️ Use case: All files in the current directory

```bash
> encoding-checker

[ascii] .gitignore
[ascii] index.js
[utf-8] package.json
[utf-8] README.md
```

### ➡️ Use case: All *.md files in current directory

```bash
encoding-checker -p "*.md"
```

### ➡️ Use case: Recursive directory

```bash
encoding-checker -p "**"
encoding-checker -p "../**"
```

### ➡️ Use case: Ignore all files with encoding "ascii"

```bash
encoding-checker -i "ascii"
```

### ➡️ Use case: Allow only UTF-8 (and ASCII) files

```bash
encoding-checker -p "src/**" -i "utf-8"
```

### ➡️ Use case: Report without failing

```bash
encoding-checker -p "**" -i "utf-8" --no-fail
```

### ➡️ Use case: Append number of results

```bash
encoding-checker -v
```

### ➡️ Use case: Gate in CI or pre-commit

GitHub Actions step, fails the job when a file is not UTF-8:

```yaml
- run: npx encoding-checker -p "src/**" -i "utf-8"
```

Git `pre-commit` hook (e.g. `.husky/pre-commit`):

```bash
npx encoding-checker -p "src/**" -i "utf-8"
```

## License

[The MIT License](https://piecioshka.mit-license.org) @ 2026
