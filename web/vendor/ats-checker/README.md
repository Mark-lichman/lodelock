# Vendored: @pranavraut033/ats-checker 2.0.0

Lodelock calls this library only through `web/keywords.js`. A Lodelock scorer can replace it there.

- Source: https://github.com/Pranavraut033/ats-checker
- Package: https://www.npmjs.com/package/@pranavraut033/ats-checker
- Version: 2.0.0, pinned
- npm integrity: `sha512-bSUzZcKsy0COcLc6QmQaicuDLR9GqAqiBnciznQtMOOpDZ6Wi5HLCTABcIIwFBORlTJjicO04uSNcFr9FByJHw==`
- Files copied unchanged from the package's `dist/` folder:

| File | SHA-256 |
|---|---|
| `index.mjs` | `b8a37befcce97bad569cdfef19a0c373f1b57544e4ea868c941e4c153da1e4b1` |
| `chunk-JAFFS7YZ.mjs` | `a67ead5d0db67ac9c17b45c0e3660ba25ce6761984e3a0e27c15d87a2b161e75` |

The library makes no network calls. Lodelock calls only `analyzeResume`, which runs in the browser. The library's optional AI path (`analyzeResumeAsync` with an `llm` client) is never used.

To update: run `npm pack @pranavraut033/ats-checker@<version>`, copy the two files from `dist/`, update this table, and run `npm test`. A test in `test/keywords.test.mjs` checks these hashes.

## License

MIT License

Copyright (c) Pranav Raut

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
