# Nak Voxel Studio 1.1.0 verification

**Scope:** local integration build based on `e6814a76b990f66f78e1fba21f0d10fc18b41233`. No live site, remote branch or installed Minecraft world is changed by this bundle.

| Check | Result |
| --- | --- |
| Node tests | 32 passed, including lens projection/picking, model math, add-on round-trip, release packaging and offline model transport |
| Compiled editor on Chromium | Direct file and loopback HTTP editor workflows passed: create a blank entity; first voxel; load entity or held-item example; save; recover a replaced project; select, paint, animate; export and reopen the downloaded pack |
| Combined UX regressions | Perspective presets/reset and fixed orthographic views, hidden-cell paint boundaries, keyboard face focus, exact retiming of overlapping keys, menu/dialog focus continuity, and compact layout hit-testing passed |
| Real MCP workflow | Verified stdio initialize/list/call, loopback editor pairing, bounded context, review before apply, single undo, rejecting a stale revision, and revoking sharing. No model inference, credentials or paid API calls |
| Local Codex CLI interoperability | Installed Codex app-server discovered both tools using an isolated temporary configuration. No modifications to a real user configuration |
| Pre-existing local model path | Mocked, opt-in local model response, source-switch cancellation, review/apply/undo, and exact project round trip passed |

**Test environment:** Linux, Node v24.24.0, Chromium 158.0.8127.0, Codex CLI 0.172.0-alpha.2. Responsive tests use browser viewports, not physical phones. Windows PowerShell handoff and Claude Code were not executed; their generated commands were checked for expected form. No live model, Minecraft runtime or newly published deployment was tested. This update does not guarantee identical visuals on all devices.

## Historical 1.0 validation (not rerun in full for 1.1.0)

**Bedrock runtime behavior remains unverified.** This build targets Bedrock Edition 26.0 (1.26.0 in the files). Java Edition is outside the scope of the exporter.

## Automated results

| Check | Result |
| --- | --- |
| Node model, editor math, converter, archive, agent, export and release tests | 30 passed, 0 failed, 0 skipped |
| Chromium through the included loopback server | Passed, including a mocked local model request |
| Chromium with the standalone document injected and networking disabled | Passed without the local server test |
| Offline agent dialog, Chromium with a delayed mock | Passed provider switching, cancellation, review, apply, undo, redo and save/load |
| Microsoft Minecraft Creator Tools 0.23.1 | Main, cooperative add-on and current-platform suites exited 0 on both archives |
| Independent ZIP, JSON and PNG checks | Both archives passed CRC checks, JSON parsing and PNG verification |
| Clean rebuild of the extracted source ZIP | 30 tests passed again. All four rebuilt files matched byte for byte. |

Environment used Debian Linux, Node 24.22.3, npm 11.19.1, Playwright Core 1.66.1 and Chromium 156.0.8078.79. No external model received a message. No tokens or paid credits were used for model API calls.

### Regression coverage

- **Packaging.** The release regression plants a stale build and a marker in a temporary source tree. The packaged editor contains the marker and matches the editor inside the ZIP. The sample in the ZIP matches the standalone sample.
- **Modeling and painting.** The browser rotates a 1 × 2 × 1 selection through four quarter turns and compares the saved cells. It checks undo after deletion and undo/redo on a painted face.
- **GLB.** Fixtures cover white defaults, linear-to-sRGB conversion including dark values, invalid colors and material references, non-indexed strided geometry and nested transforms.
- **Animation.** Tests project handle movement through rotated and scaled parents, compare frame values with the exported clips, and check pivot and track references after renaming a bone.
- **Visibility.** Tests cover an eight-block translation and sample all eight corners of a nested animated limb at 101 times. Both exported dimensions must cover every tested pose.
- **Project size and local AI.** Both assets were filled with 4,096 individually painted cells each. An additional run with distinct pixel colors round-tripped 8,687,566 bytes of JSON through both the project parser and a 6,816,280-byte full add-on. The serialized data matched exactly. An input beyond the revised 16 MiB limit was rejected. Mock requests tested explicit consent and abort propagation.

### Browser path

The Playwright script loaded the built HTML, checked rendered voxel pixels and animation diamonds, then used the visible editor controls. It exercised play and pause, timeline scrubbing, key insertion, dragging, deletion, duration changes and interpolation. It selected all three entity states, created a box, assigned its voxels to a new bone, reparented it, changed its pivot, toggled visibility and authored position, rotation and scale keys. It also added and erased individual voxels directly on a new box and dragged the X-axis handle to create a position key.

The script painted a face and downloaded its PNG, changed entity health and item nutrition, edited the held item's Use clip, previewed an offline recipe, applied it and undid it. The HTTP test intercepted the exact loopback API URL. It verified that an unchecked consent box sent zero requests, that a checked box resulted in one intercepted request with no cookies or authorization, and that a pivot change required Apply and could be undone.

The script downloaded both project and add-on files, decompressed both pack members, compared the embedded snapshot with the project, opened the saved project, converted the sample GLB into 454 voxels at resolution 16, undid and redid the conversion, and reopened the downloaded add-on. It checked viewport widths of 1920, 1280, 1024, 768 and 390 pixels, plus the narrow-screen drawer. No uncaught page errors or unexpected requests occurred. These checks cover a representative interaction path and do not certify every browser, gesture or device.

A separate offline Chromium run replaced fetch with a manually completed promise. It verified that switching to recipes, closing the pending dialog and canceling review left the project unchanged even when a response arrived late. An approved pivot edit survived redo and exact file round trips. Four mock requests ran after opt-in. No request was made before consent.

### Pack checks

The reference scene has 2,091 fox voxels on 11 bones. Its exported geometry merges those cells into 176 solid cuboids without changing their base colors or bone assignment. A separate test checks a painted face's UV and the corresponding RGBA bytes in its exported PNG. Tests cover slot binding, controllers and transitions, geometry and texture references, language keys, spawn-egg settings, reciprocal UUID dependencies, independent export IDs, decorative item-only packs, omitted assets and malformed files.

Both the fixture and a separate edited pack downloaded by Chromium contain two nested packs. Python's ZIP reader verified outer and inner CRCs. Each contains 16 parseable JSON files, five readable PNGs and one language file across 18 resource and four behavior entries. Pillow verified and decoded the PNGs. The editor reopened its own exported snapshots.

| Creator Tools suite, per archive | Passed checks | Errors | Warnings | Recommendations | No applicable item |
| --- | ---: | ---: | ---: | ---: | ---: |
| main | 40 | 0 | 0 | 4 | 14 |
| addon | 6 | 0 | 0 | 0 | 1 |
| currentplatform | 3 | 0 | 0 | 2 | 2 |

The recommendations concern the deliberate 1.26.0 patch target relative to the validator's bundled 1.26.60 reference. Inapplicable checks are excluded from the pass counts. Creator Tools ran with `--isolated` and external connections disabled. The CLI logged its fallback to the bundled version when the optional online version check was unavailable. The zero-warning counts above refer to the pack findings in the JSON reports. These are structural checks. They do not simulate the game. The initial validator findings about naming, pack scope, reciprocal dependencies, versioning and texture layout were addressed before these checks.

The source ZIP includes raw JSON reports and the Node and browser run transcript under `tests/validation/`. The regenerated `Ember Grove.mcaddon` was validated directly, using fresh output directories. The edited browser download was checked as `EmberEdited.mcaddon`. Its reports use the `edited-` prefix. Browser exports get different UUIDs on each run.

### Reproduce

Run `npm ci`, `npm run build`, `npm run samples`, `npm test` and `npm run test:ui` from the source directory. Set `CHROME_PATH` to a Chrome or Chromium executable. Set `NAK_OPEN=offline` to run the network-disabled variant. Run `node tests/qa-agent-dialog.mjs` separately for delayed responses and dialog cancellation. Set `NAK_TEST_EXPORT` to a local output filename to keep the edited archive. See the README for browser selection and the Windows launcher.

For the optional [Microsoft Creator Tools CLI](https://learn.microsoft.com/en-us/minecraft/creator/documents/mctoolsoverview), use version 0.23.1 and a fresh report directory per run. From the extracted project, run these commands with `mct` on PATH.

```sh
mct validate main --isolated --if "samples/Ember Grove.mcaddon" -f --json -o reports/main
mct validate addon --isolated --if "samples/Ember Grove.mcaddon" -f --json -o reports/addon
mct validate currentplatform --isolated --if "samples/Ember Grove.mcaddon" -f --json -o reports/currentplatform
```

### Release reproducibility

The release check extracts the source ZIP into a fresh directory, installs the locked dependencies from the local npm cache, runs the automated suite and repackages from source. It compares the new HTML, add-on, test report and complete ZIP with the four release artifacts byte for byte.

### Build fingerprints

| File | SHA-256 |
| --- | --- |
| Standalone HTML | `7ad6d63e8f928c8be367aa63f7c9475f075a8d5ebdf22c1ea8d776e186de2314` |
| Ember Grove.mcaddon | `c3ab457ac36a043f3b0b8f30cf11361d22fb2e2cac79aff446f52309ce3c8c50` |
| Ember Grove.nak | `41f7bffd62496723475618b5ebb4a2e372a002acf5022e4ca2a34c094e2229b4` |
| Mint Crystal.glb | `ead2dceff7288db4049975a80a61f878a81c475e0e7af9c3e4ab2927411e8de3` |
| Edited browser download used for validation | `87267d65560ac27f541fe82b3d07566828dc7eb877d8f247ed7642e962dad4e2` |

## Remaining hands-on checks

- The managed Chromium policy blocked direct `file://` navigation with `ERR_BLOCKED_BY_ADMINISTRATOR`. The offline test used the same HTML bytes in a network-disabled page. The Windows command launcher and OS file association were not run on Windows.
- Install the sample in Minecraft Bedrock on a disposable world, activate both packs, and inspect its content log. Verify the spawn egg, `/summon nak_grove:ember_fox`, wandering, collision, fall state, UV orientation and pivot directions.
- Run `/give @s nak_grove:sunberry_pop 3`. Check both first- and third-person attachment positions, walking and eating transitions, use duration and return to idle. The isolated editor preview does not render a player. Grip offsets and holder queries need real-device confirmation.
- A live user-hosted model and its CORS policy were not tested. The mock verified the request, consent and edit boundary. The endpoint implementation is limited to a user-controlled local OpenAI-compatible server.
- Large or complex GLBs can exceed the bounded surface sampler. Test representative user assets, especially thin parts. Image textures, rig import and arbitrary third-party add-on import are unsupported.

