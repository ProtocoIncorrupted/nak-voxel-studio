# Nak Voxel Studio

**Create Minecraft Bedrock add-ons without writing code.** Build and paint voxels by hand, animate bones with keyframes, or connect a local AI agent to suggest edits you can review and undo.

[Open the included editor](build/Nak%20Voxel%20Studio.html) · [Sample add-on](samples/Ember%20Grove.mcaddon) · [Published releases](https://github.com/ProtocoIncorrupted/nak-voxel-studio/releases)

A visual voxel, texture and animation editor for **Minecraft Bedrock Edition 26.0** (JSON version 1.26.0). Version 1.1.0 builds one custom creature, one held item, or both in the same add-on. It has no Java Edition exporter. This is an independent open-source project without affiliation or endorsement from Mojang or Microsoft.

![Ember Fox in the Nak Voxel Studio editor with the bone outliner and animation timeline](docs/ember-fox.png)

[Release notes](CHANGELOG.md)

## Quickstart

Choose **Code → Download ZIP** on GitHub, or clone this repository. The standalone editor is included. On first launch you already have a blank entity. Click **Add first voxel**, then click a voxel face to build outward. To try an animated rig, choose **Examples → Ember Fox → Open example**, then press **Space**. Use **Save project** to keep an editable copy before exporting.

Extract the whole ZIP first. On Windows, double-click `Launch Nak Voxel Studio.cmd`. On any desktop, open `build/Nak Voxel Studio.html` in a modern browser. The standalone HTML has the same editor, fonts and sample art. No install, login or network connection is required to edit or export. If a managed browser blocks local HTML, see the optional local server below.

The editor starts in **Model** with **Root** and the Add voxel brush selected. **New model** in the top bar creates an entity, held item or both. The folder button beside it opens the project menu, including **Browse examples**. Both **Ember Fox** and **Sunberry Pop** are included in the example pack. **Save project** downloads a `.nak` JSON file. All edits live in memory until you save. Keep the project file, including when a browser preview prevents downloads. If embedded controls are restricted, download the HTML and open it directly.

## Make a creature or item

1. Choose **New model**, name the pack, and start with an entity, a held item or both. Pick a distinct namespace such as `studio_lantern`. The namespace and the asset ID form its game identifier. Keep them stable if a world already refers to the asset.
2. In **Model**, choose **Add box**. Set integer origin, size and color. Existing cells stay intact. **A** adds one voxel to a face or ground, **E** erases, **V** selects. Click a bone to work on its whole set of voxels. Use **Shift-click** or **B** for a selection. A box selection reaches through the model. The inspector can move cells or rotate them in 90° increments. Edits that would overlap cells are rejected.
3. Click **+** beside Outliner to create a bone for the selection, or use **Assign to bone**. Choose a parent, then set the pivot in the inspector. **P** shows draggable pivot handles. The bone menu can rename or merge a child into its parent. Hiding a bone hides its descendants from the viewport. Hidden bones still export.
4. In **Paint**, pick a swatch or enter a hex color. Draw on a face to edit a pixel, then refine the 4 × 4 face in the inspector. **Alt-click** samples a color. The voxel brush replaces all face details on a cell. Fill traverses touching cells of the same base color, including across visible bones. Hidden bones and their descendants are barriers: their cells and painted detail are not touched. The eraser restores the base color of a pixel. **Save PNG** exports the generated atlas.
5. In **Animate**, select a bone and clip, scrub the ruler, and drag an axis handle using **G**, **R** or **S**. Numeric fields also set keys. **K** inserts a full transform pose. The diamond next to one channel toggles its key. Focus a diamond and press Enter to seek or the left and right arrow keys to move it one tick. Drag a timeline diamond to retime it or right-click to remove it. If diamonds overlap, open **Inspector → Clip settings → Edit key timing** to pick a key by channel and exact frame. Apply the same frame to seek without changing the project, or enter a free destination frame to move it. Clip duration changes proportionally retime all tracks. Edits that collapse two keys onto the same tick are rejected. **Space** previews the clip. Use **Ctrl+Z** and **Ctrl+Shift+Z** to undo or redo. Undo also restores the active tool, selection, hidden bones and chosen paint face.
6. **Behavior** edits the selected asset's name, ID and inclusion. Entity settings cover health, movement, wandering, look behavior, gravity, collision and spawn egg colors. Items support nutrition, stack size, use duration, hand grip and mounting angle. Turn off Edible for a decorative held item. That removes its active use behavior.

Drag empty space or right-drag to orbit. Shift-drag empty space or middle-drag to pan. Scroll to zoom. **Home** frames the model. Choose **Camera → Lens** for a 25°, 35°, 45°, 60° or 75° perspective field of view; Reset restores 45°. Axis views remain orthographic. The lens is a view setting, not a model edit. Click the colored axis endpoints for fixed views. On a narrow screen use the two panel buttons near the top of the viewport. Desktop keyboard and mouse are recommended for precise work.

## Install a Bedrock pack

**Export → Download .mcaddon** creates a ZIP containing a resource pack and a behavior pack, each packaged as a `.mcpack` with a root manifest. The packs have reciprocal dependencies and the resource pack is world-scoped. Each browser export creates four fresh UUIDs. Remove or disable previous copies before testing the same identifiers. This workflow creates new packs rather than upgrading an existing installation in place.

1. With Bedrock installed, open the downloaded `.mcaddon` using Minecraft. If a browser adds `.zip`, restore the exact `.mcaddon` extension.
2. Create a disposable test world. Activate the behavior pack and verify the matching resource pack is active. No custom scripts or experimental toggles are required by the generated files.
3. In Creative, find the spawn egg or enable cheats and run the sample commands.

```text
/summon nak_grove:ember_fox
/give @s nak_grove:sunberry_pop 3
```

4. Inspect the creature at rest, walking and off the ground. Equip and use the pop in first and third person. Check the content log and adjust grip, scale, collision or pivots as necessary. Static validation passed for the supplied example. Actual game import, runtime rendering, camera offsets and owner-state queries require testing on a Bedrock device.

The `.mcaddon` is the direct Minecraft handoff. A browser cannot silently install packs, switch on world settings or control the game. **Open project or .mcaddon** reopens files produced by this editor. The resource pack icon contains an editable snapshot in a private ancillary PNG chunk named `naKs`. Only included assets enter that snapshot. Removing PNG metadata or editing the pack manually can invalidate it or leave it out of sync with the game files. The editor does not reverse-engineer arbitrary third-party packs.

## How animation exports work

The geometry uses named bones, parent links and pivots. Each voxel is one Bedrock model pixel. Coordinates increase right, up and toward the back from the front view. Position channels are offsets in model pixels, rotation channels are degrees, and scale is a multiplier. The editor shows the local rig in isolation. Preview timing, shading and hand placement can differ from the game.

| Asset | Clips | Controller behavior |
| --- | --- | --- |
| Entity | Idle, Walk, Airborne | Movement above 0.01 selects Walk. Off-ground takes priority. |
| Held item | Idle, Walk, Use | Movement selects Walk. The use query takes priority where the holder exposes it. The edible sample has a use action. |

Clips support linear, stepped and smooth interpolation. Smooth easing is sampled at 20 ticks per second. Steps use paired pre/post values. Turning off looping holds the last frame until a state transition. The client entity and attachable each reference their own render controller, animation controller, geometry and atlas. The held rig has a slot-bound parent, separate first- and third-person poses and a player ownership filter. It does not replace the player skeleton. The editor cannot guarantee that every game version exposes the same holder movement or use queries.

## GLB import and project limits

Select the destination asset, open **Model → GLB**, choose `samples/Mint Crystal.glb` or your own model, and adjust the longest side. Preview the result before **Replace model**. The conversion replaces voxels, rig and clips on the active asset in one undoable edit.

The importer samples triangle surfaces using the active glTF 2.0 scene and static node transforms. It supports a single embedded BIN buffer, indexed or non-indexed float positions and material base color factors. Linear material colors convert to sRGB. The default is white when the material or its color is omitted. The conversion approximates a shell and can leave gaps. It does not sample image textures, preserve vertex colors, fill interiors or transfer animations. Skins, morph targets, sparse accessors, external images, compressed geometry and required extensions are unsupported. For best results, export a low-poly static mesh with separate solid-color materials.

- Each asset supports 4,096 voxels, 64 bones and 1,600 source keys. Cell coordinates run from −128 through 127. Clips last 0.1–20 seconds.
- Conversion uses a 4–32 cell longest side, at most 12 MiB of input, 2 MiB JSON, 50,000 triangles and 1.5 million sample points. Large or dense meshes may need simplification.
- Project JSON is limited to 16 MiB. Studio add-on reads are capped at 16 MiB. The archive reader only reads the expected nested resource pack and icon, with bounded decompression. It does not extract user-controlled paths.
- A software depth buffer provides orbiting and pixel picking without a GPU requirement. Very large rigs and atlases can slow playback. Solid voxels of the same color and bone merge into cuboids at export. Individually painted faces retain their tiles.

## Pair a real MCP agent

1. Extract the **source ZIP** (or clone and run `npm ci && npm run build`); the standalone HTML alone does not contain a Node server. Install Node 22+ and a local MCP client, such as Codex or Claude Code.
2. Open **AI Agent → Connect an agent via MCP → Connect your agent**. Choose your shell/client and copy the setup command or instructions for your coding agent. Run the command in the extracted project folder. It registers a stdio server using the absolute path, without an API key.
3. Restart the local client or reload its MCP servers. Open **http://127.0.0.1:46461/studio** on that computer, reopen your saved project if necessary, then click **AI Agent → Enable sharing with local agent**. A connected status requires a real MCP initialize/initialized exchange. A different tab, the hosted demo or a file opened from disk cannot silently share your model.
4. Try asking your agent: “Inspect my selected bone, then propose moving its pivot one unit upward.” The agent reads `nak_get_context` and can call `nak_propose_edits` with the returned revision and 1–24 typed recolor, box, pivot or key commands. Open **AI Agent → Review proposal**, inspect the 3D preview and choose **Apply edits** or cancel. One undo reverts the batch. Changed revisions invalidate pending proposals.

**Checks:** `node tests/mcp-browser.mjs` exercises real stdio and browser review/apply/undo; `node tests/mcp-codex.mjs` verifies tool registration using an installed Codex CLI with an isolated temporary configuration. Neither uses model inference.

**Scope:** One editor and one agent at a time. The stdio process serves the editor only on numeric loopback. Browser writes require the matching Host and Origin; an in-memory token authorizes only the paired tab. The agent can read the title, namespace, selected asset and bone, rig pivots, clip lengths and voxel count. It cannot read arbitrary files, run shell commands, see raw voxel textures or apply edits itself through these tools. Your agent/provider may receive the shared context. **Disconnect** revokes access immediately; without a recent editor heartbeat the tools refuse requests. Closing the local agent stops the companion. Don't forward the port. Remote cloud agents, a remote ChatGPT tab or a hosted editor cannot connect this way.

If the port is busy, quit another Nak MCP client first. Without the bridge, the entire editor still works offline. The recipe demo uses no AI. The separate local-model option below is not MCP.

## Optional local AI

**AI Agent** opens the MCP connection panel. The separate **Offline recipes (not AI)** option never contacts a model. To use a model, run a trusted local OpenAI-compatible server and choose **Local AI server**. Set the port and model ID. The app accepts only `http://127.0.0.1:<port>/v1/chat/completions` with no authentication, no redirects, omitted cookies and no referrer. There is no cloud API key field or automatic connection. Use a model that runs locally and does not forward requests. The studio has no control over a separate server's own logging or billing.

The server must permit CORS from the editor's origin. Use a loopback-only server and allow only the origin you need. If your server disallows the opaque origin of local files, launch the studio through `npm start` and authorize that specific local origin. Do not expose an unauthenticated service on a public interface.

Each local preview needs fresh consent. Closing the dialog or switching back to offline recipes cancels a pending request. Late results are ignored. The request contains your prompt, selected bone and clip, bone IDs, parents and pivots, clip names and durations, voxel count and the edit schema. It excludes voxel colors, project title, source files and account credentials. Keep private information out of the prompt. No prompts, endpoint settings or responses are saved to browser storage or the project. A response may propose 1–24 bounded `box`, `pivot`, `recolor` or `key` edits. The studio checks the entire proposed project, shows an edit list and model preview, then waits for **Apply edits**. A single undo reverts the batch. No model output is executed as code.

## Build, test and reproduce

The distributable includes a prebuilt editor. Development requires Node.js 22 or later and npm. Dependencies are pinned in `package-lock.json`. For the browser tests, set `CHROME_PATH` to an installed Chrome or Chromium executable. The separate agent dialog test defaults to `/usr/bin/chromium` and runs offline with a controlled mock. It needs no model or credentials.

```sh
npm ci
npm run build
npm run samples
npm test
npm run test:ui
npm run test:update
# Optional: verifies discovery with an installed Codex CLI, no model call
node tests/mcp-codex.mjs
npm run package
```

`npm start` serves only the compiled document on a random loopback port using Node's standard library. It prints the local address. Stop with Ctrl+C. This optional server also works with the prebuilt file before installing dependencies.

The Playwright test uses an installed Chromium or Chrome. Set `CHROME_PATH` to the browser executable if auto-detection fails. Set `NAK_OPEN=offline` to test the entire standalone document injected into a network-disabled page. Use `NAK_OPEN=file` to test direct file navigation where browser policy allows. The HTTP test intercepts a localhost request with a mock response. The unit tests need no model or API account.

`npm run samples` regenerates the project, crystal and add-on using four fixed sample UUIDs and a fixed ZIP timestamp. Interactive exports use random UUIDs. `npm run package` rebuilds the standalone editor and bundled samples from current source, then writes the source ZIP and separate deliverables in `release/`. See `TEST-REPORT.md` for the completed checks and remaining hands-on tests.

## Source map

| File | Responsibility |
| --- | --- |
| `src/app.js`, `src/ui.js`, `src/style.css` | Workspace, gestures, tools, dialogs and history |
| `src/model.js`, `src/sample.js` | Project schema, validation, interpolation and original samples |
| `src/space.js` | Hierarchical matrices, perspective and orthographic projection, rasterization and picking |
| `src/glb.js` | Restricted binary glTF conversion |
| `src/agent.js` | Opt-in local model transport and checked edit plans |
| `src/bedrock.js`, `src/archive.js` | Geometry merging, UV tiles, controllers, PNG and pack I/O |
| `scripts/`, `tests/` | Builds, sample generators, package assembly and verification |

## Contributing

See the [development workflow](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). Bug reports with a small reproducible project are especially useful.

## References and licensing

Original code and sample assets are MIT licensed. See `LICENSE`. The embedded Inter font uses the SIL Open Font License. Lucide icons use ISC and MIT terms, and fflate uses MIT. The notices appear in [THIRD_PARTY.txt](THIRD_PARTY.txt) and in the HTML. Development tools include esbuild and Prettier (MIT) and Playwright Core (Apache-2.0). No Minecraft textures, models, logos or game code are distributed.

The implementation follows Microsoft Learn guidance on [entity modeling and animation](https://learn.microsoft.com/en-us/minecraft/creator/documents/entitymodelingandanimation), [attachables](https://learn.microsoft.com/en-us/minecraft/creator/documents/attachables), [new entity types and spawn eggs](https://learn.microsoft.com/en-us/minecraft/creator/documents/introductiontoaddentity), [file extensions](https://learn.microsoft.com/en-us/minecraft/creator/documents/minecraftfileextensions), [cooperative add-ons](https://learn.microsoft.com/en-us/minecraft/creator/documents/practices/guidelinesforbuildingcooperativeaddons), [version 1.26.0](https://learn.microsoft.com/en-us/minecraft/creator/documents/update1.26.0), [use modifiers](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/itemreference/examples/itemcomponents/minecraft_use_modifiers) and [Molang queries](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/molangreference/examples/molangconcepts/queryfunctions).

