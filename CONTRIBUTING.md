# Contributing to Nak Voxel Studio

Read the [code of conduct](CODE_OF_CONDUCT.md). For a larger change, open an issue explaining the creator workflow and the problem first. Bug reports should include the browser, OS, steps, expected result and actual result. Use a minimal example you can share publicly. Leave out credentials, private projects and endpoint logs.

1. Fork the repository, create a topic branch and install Node.js 22 or newer.
2. Run `npm ci`, then `npm run build` and `npm start`. Open the printed loopback URL. Rebuild and refresh after edits.
3. Edit the source under `src/`. Add a regression test in `tests/` for a bug fix. Preserve offline editing, bounded imports and explicit consent for local AI.
4. Run `npm test`. Set `CHROME_PATH` to Chrome or Chromium and run `npm run test:ui` and `node tests/qa-agent-dialog.mjs`. For exporter changes, see [pack validation](TEST-REPORT.md#reproduce).
5. Run `npm run package` and review the diff. Include updated generated HTML and fixtures when their source changes. Keep local builds in `release/` out of the commit.

Open a pull request describing the change, tests run and any checks you could not perform. Identify the exact Bedrock version for in-game results. Submit only work you can contribute under MIT and include notices for third-party material.
