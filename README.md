# Patch

Patch is open source under the [MIT license](LICENSE). Outside contributions are currently paused.

[Open Patch](https://patch.northstarsoftware.com/) to model a fixed or standing desk, place equipment and check wiring. Try the height slider on the **Studio desk** preview or [open the example directly](https://patch.northstarsoftware.com/#studio). You can edit the sample without signing in. Use **?** for the controls and build identifier.

## A two-minute check

1. Select **C01** in the sample workspace. At 720 mm and 0°, the route needs 2,238 mm. The remaining 262 mm of the 2.5 m cable hangs below the desk, leaving 112 mm beyond the 150 mm service allowance.
2. Press **Extend**. The tower stays on the floor and the curve pulls taut. At 1,220 mm and 0° the route needs 2,679 mm. The cable falls 179 mm short of the route and 329 mm short of the preferred length.
3. Use **Show worst pose**. The maximum sampled requirement is 2,699 mm. Change **Installed** to **3** metres and press Enter. Expect 151 mm spare including the allowance.
4. Try **X-ray** and drag clip 2 on the tray. Double-click a cable to place another clip. Undo with Ctrl+Z. In **Schematic**, move a symbol and verify the physical length stays the same.
5. In **Blueprint**, choose the physical views, wiring, schedule, shopping list, routing and labels you need. Compare C01 with the inspector. Print at 100% on Letter or A4 with browser headers and footers disabled. Measure the 50 mm reference line before cutting the 78 × 18 mm labels.

## Model your desk

1. Choose **New project**. Start with a preset or enter your width, depth and top thickness in millimetres or inches. Choose a finish and set the height or travel limits. For a fixed desk, select the desk in the editor to adjust square leg width and insets or switch to two columns.
2. Choose **Add equipment**. Use **Custom device** for a box with your own dimensions and no assumed sockets. **Add port** lets you click a face or enter offsets to the socket centre from the left and bottom as seen from outside. Use local coordinates for recessed sockets.
3. Use **Plan** to see the grid and the selected item's edge gaps. Drag to align centres or edges. Hold Alt to skip magnets. Drag the round grip at the rear corner to rotate. It snaps near multiples of 15° unless you hold Alt. Use **R** or **Shift+R** for quarter turns, or enter an angle. Displays and arms have separate swivel controls.
4. Choose **Measure** and click two points. The ruler snaps to visible corners, centres and sockets. It measures horizontal distance, ignoring height. Press Escape or choose **Done**. Use the focus button beside zoom to inspect the selection.
5. Check overlap warnings. **Show height** moves to a conflicting height. When available, **Find open space** moves one independent device to a clear spot. Undo restores its original position. **Blueprint** includes an **Equipment placement** sheet for reproducing the arrangement.

## Your projects

Choose **Patch** or the browser's Back button to return to Projects. A saved desk has its own address, so reloading reopens it. The address only works for its owner. The example stays available alongside saved desk cards. Use the card menu to duplicate, rename, open revision history or delete. Deleting asks for confirmation, then permanently removes the project and all its revisions. Choose the desk name in the editor to rename the draft, start a blank desk or load the example. **Add equipment** accepts generic shapes or one model per line, including quantities such as `2 × Dell S2721QS`. Review types, dimensions and sources before adding. Adjust ports in the inspector. **Reuse saved equipment** copies selected devices from the listed revision into the current desk and assigns fresh placements. Changes to one copy cannot update another desk.

Sign in on the canonical site with North Star Accounts. Save explicitly with **Ctrl+S**. Guest edits use temporary session storage in this tab for reload and sign-in recovery. Closing the tab, disabling storage or exceeding its quota can lose the draft. Signed-in edits require an explicit save before reloading. **Download file** in the desk menu writes the current draft to a `.patch.json` file, with or without an account. The file holds the desk only, with no account, project or revision identity. **Open file** checks a file of up to 1 MB and opens it as a new unsaved desk. Saving records geometry, wiring, schematic positions, camera choices, X-ray and selection. View changes alone do not flag the document as edited. Each save appends a revision. The history picker shows up to 100 recent revisions. Saving an older revision creates a copy. If another tab saved first, reopen its version or save your own copy. Blueprint uses the displayed revision or current draft.

Private project access is checked on the Worker using the verified issuer and subject. The Patch session lasts eight hours. The app requests only the OpenID identity scope. Signing out ends the Patch session on this browser.

### Editing the workspace

- Choose a fixed camera from the menu in each pane. Top-down shows the desktop in its true proportions. Use Three-quarter for an overview and Rear three-quarter to inspect rear sockets and cable runs. Front, Back, Left side and Right side show heights.
- Drag the desktop or its double arrow to change height. Select the display to expose its swivel arc and corner orientation button. Drag the shaft grip up and down in an elevation or three-quarter view. The screen stays above the desktop. The toolbar still offers Extend, Contract and Stop. Each pane fits the chosen front, back, left, right, top-down or either three-quarter view. Drag empty space to pan, scroll to zoom and click empty space to clear selection.
- Select an empty arm and choose **Add mounted monitor** or choose an existing display. Drag a freestanding screen near a free arm tip to snap it into place, or use **Display support** to switch arms or return to a desktop stand. Each arm supports one screen. Enter the base size and clearance under **Stand dimensions**. If only a screen diagonal is known, **Estimate from screen diagonal** uses the active panel ratio and equal borders on all sides. Check the estimate against the enclosure. A taller arm may be needed for portrait mode. The sampled travel estimate uses the chosen shaft height.
- Use the eye beside an item to switch to a faint outline. Hidden devices stay in the plan and move to the end of their list. Their geometry stops occluding the cables. X-ray reveals the full runs. In the normal view the selected cable becomes dotted where a solid obscures it.
- In Studio, connect the Workstation 3.5 mm output to the Left speaker input. Connect its **Speaker link out** to the Right speaker input. Select either cable and choose **Route through tray**. X-ray shows the attached clips. Drag them to adjust the run. Older saved speakers may need an output added with **Add port**.
- Choose **Natural**, set **Sag** to **Automatic** and enter the installed length. Watch the cable hang and pull taut in Front view. A blank length previews 16% sag. **Manual** keeps a fixed sag percentage. Existing hand-set percentages stay manual. Choose **Straight** for taut runs. The **90° turns** and **Elliptical** presets are also available. Selecting another preset resets manual handles.
- Double-click a cable to place a free point. Drag it in Front to change height, or Top-down to change depth. Click a point or port and drag the Bézier handles to adjust the curve. Hold Alt to move one handle independently. **Auto** resets the selected handles. Double-click a point, use **Remove**, or select it and press Delete to remove it. Undo with Ctrl+Z.
- **Add point** also offers fixed clips and desktop edge wraps. Drag a clip to snap to an edge or a visible surface, or hold Alt to skip snapping.
- Select a device and use Ctrl+C and Ctrl+V to create an independently editable copy of the entire attachment tree without wiring. One undo removes the whole pasted group. Delete removes an item, with confirmation for attached cables. Use Ctrl+Z to undo. Drag the panel boundaries or the horizontal handles inside each panel to resize. Double-click a handle to reset it.
- With a device selected, the arrow keys move it 10 mm in plan, or 1 mm with Shift. Holding a key makes one undo step. Backspace also deletes and Ctrl+Y also redoes. Shortcuts pause while you type or a dialog is open.
- Making the desktop smaller moves desk equipment back inside it. The desk panel names anything too large to fit. Removing a support leaves its equipment and clips where they were, still travelling with the desk or standing on the floor.
- Choose **mm / m** in the status bar to show inches and feet. This browser remembers the choice. Documents always store millimetres, and a value you do not edit is never rewritten.
- Use the moon or sun in the header to switch between dark and light mode. Patch starts with your system preference and remembers your choice in this browser. Printed blueprints and PDFs use light paper in either mode.
- Select a device before **Connect ports** to start with its first available port. Search by device, connector, port label or ID. **Add port** opens a draft. Confirm to apply it to the desk, then save the project to persist it.

### Sample ratings

Stock equipment and supported new connections start with editable **Sample** values. Check each group against your model or cable markings before selecting **Confirm values**. Use **Clear** for unknowns. Manual ports start empty. Reopening a project keeps cleared fields empty.

- A wall outlet stays on the floor side of the plan. New power strips have a mains input, and new towers and laptops have a 3.5 mm output. Equipment already on a desk keeps its own ports, so add these from the inspector if needed. A lead from an AC outlet to a DC input stands for the supplied adapter.
- Peripheral examples ask for 12 Mb/s and 0.5–1 W. Their USB leads model 480 Mb/s and 2.5 W. See [USB-IF speed terminology](https://www.usb.org/sites/default/files/usb-if_original_logo_usage_guidelines_final_2024.01.29.pdf) and [USB bus power limits](https://compliance.usb.org/index.asp?Format=Standard&UpdateFile=Policies).
- Display examples request 2560 × 1440 at 60 Hz, 8 bpc RGB without DSC. DisplayPort uses four [HBR2 lanes](https://www.vesa.org/wp-content/uploads/2017/06/VESA-DP-Tech-Update-62117.pdf#page=13) at 5.4 Gb/s each. [Premium High Speed HDMI](https://www.hdmi.org/spec/premiumcable) uses 18 Gb/s. These are raw link rates. A USB-C data rating describes USB traffic independently of video.
- A 0 W signal path supplies no operating power to the device. Check the separate power input for its modeled load. Example wattages are planning assumptions. Verify actual cable length, certification, supply direction and shared power limits separately.

### Estimates and limits

- Patch sums the same 3D segments used to draw the cable, including hidden portions. Each cubic uses 32 steps. Automatic sag uses spare length first between fixed and moving supports, then on other free spans. The inspector reports extra cable that needs to be coiled when the available drop runs out. If the cable is too short, the drawing shows the required connection and the inspector reports the missing length.
- Reach checks pull out automatic sag while keeping the bends and manual controls. Service slack is a target reserve within the installed length. Patch checks relevant desk limits, the current pose and arm samples every 5° from −60° to +60°. It checks coupled pairs together and uses a bounded search for three or more interacting arms.
- Purchase lengths are suggestions. Patch picks the next common size above the longest sampled route plus slack: 0.5, 1, 1.5, 2, 3, 5, 10 or 15 m, or 1, 3, 6, 10, 15, 25 or 50 ft. A blank installed length stays unknown until you set it. **To buy** in Blueprint groups missing, short and low-slack cables.
- Profiles are snapshots. Generic dimensions and port locations need review. A floor tower slides against the desk frame, accounting for its angle and the full height range. A clamp stays inside the desk footprint. Overlap checks compare oriented boxes for individual parts throughout desk travel at the current swivel angles. Hidden parts count. Touching faces are allowed. Curved parts can warn early. Warnings allow intentional overlaps. Automatic placement uses rectangular footprints and may miss a tight fit.
- The drawing uses representative bend radii from [Extron USB-C Pro](https://media.extron.com/public/download/files/specs/usbc_pro_cable_6203-D6.pdf) (20 mm), [Extron HD 8K HDMI](https://origin.extron.com/product/hd8k) (48 mm), [Extron DisplayPort M-M](https://media.extron.com/public/download/files/specs/displayport_m-m_cable_110617_4115-D3.pdf) (76 mm) and [Belden Cat 6+](https://catalog.belden.com/techdata/EN/CAT6--UTPPVCPATCHCORDS_techdata.pdf) (25 mm). Estimates for other leads are 15 mm for analog audio, 40 mm for mains and 30 mm for unknown connectors. A mixed lead uses the larger recognized value. Tight spaces can force smaller bends. Check the actual cable specifications. Service slack is extra length beyond the modeled bends.
- Projected jackets use 3D centerlines against the stock solids and clip the full stroke width behind each solid. The drawing rounds small grazes at edge clips within the 40 mm clearance tolerance. **Passes through the desktop** marks a deeper shortcut now, at either height limit or in the longest sampled pose. Its measured length follows that shortcut, so the real run is longer. The cable panel offers a route around an edge or through a tray. A clip named Grommet marks a real hole. Natural routes skirt rectangular equipment on the desktop when a clear path exists. Clearance warnings cover the desktop only. Crowded labels can overlap.
- USB data requests follow explicit links on hubs and docks to compare port and cable ratings up to the host. Edit **USB path to host** on a downstream port to specify its upstream socket and any documented internal stage count. Schematic shows a minimum when the count is unknown. The supplied USB hub and dock have template paths. Other models require confirmation. Power and display checks cover each individual cable and its ports. Display checks compare one resolution, refresh rate, colour depth and compression setting at a time. A different configuration remains unconfirmed. Unknown evidence stays unknown. Model-specific forwarding, host restrictions, power budgets and end-to-end bandwidth are incomplete.
- Live search is optional. An explicit signed-in search sends the model name with a specification query to Perplexity. Keep private information out of model names. The Worker reuses results across users for 30 days. Each user gets up to five uncached attempts per UTC day. The database permits 100 attempts total including failures. This cap does not reset daily. Manual entry stays available.
- Each save request is limited to 512 KiB, 256 devices, 512 cables, 128 ports per device and 128 anchors per cable.

## Development

Use Git, Node 22.24 or compatible and npm. The UI uses React, Vite, custom CSS, Three.js, SVG projections and React Flow. The Hono Worker serves the same-origin API and static assets. Zod validates documents, D1 holds revisions and sessions, and jose verifies OIDC tokens. No private SDK is required.

```sh
npm ci
npm run check
npm test
npm run build
npm run dev
```

Vite alone runs the anonymous editor. Update the Worker and client together. Existing files open with the default finish and orientation. Older builds with strict validation can reject custom devices or documents with finish, leg, monitor stand or rotation fields. For a local Worker with isolated D1 storage, build first, then run the following commands. Rebuild after frontend edits.

```sh
node node_modules/wrangler/bin/wrangler.js d1 migrations apply patch --local
npm run preview
```

A local Worker can serve the editor and health check without live credentials. To test sign-in use a separately registered HTTPS origin and test credentials. Set the matching public configuration and use an ignored local `.dev.vars` for test secrets. Never put secret values in the client bundle, Git or logs.

## Deployment

The checked-in Wrangler configuration targets the live Patch service. For a separate deployment change the Worker name, database name and ID, origin and OIDC client before any remote command. Bind the target D1 database as `DB` and the built `dist` directory as `ASSETS`. Configure the custom domain on the intended Worker in Cloudflare. The workers.dev URL is for anonymous smoke checks.

1. Register a confidential OIDC client for the exact callback `APP_ORIGIN/auth/callback`. Configure `APP_ORIGIN` without a trailing slash, `ISSUER` and `CLIENT_ID` in Worker variables. Production uses `https://patch.northstarsoftware.com/auth/callback`. The implementation expects discovery under the issuer, same-origin endpoints, PKCE S256, client secret basic authentication and EdDSA ID tokens.
2. Set `CLIENT_SECRET` and `SESSION_SECRET` as Worker secrets through Cloudflare or interactive `wrangler secret put`. Use 32 random bytes encoded as unpadded base64url for the session secret. Set `PERPLEXITY_API_KEY` only to enable live search.
3. From a clean checkout, run the checks, tests and build above. Confirm the Cloudflare account, Worker and D1 binding in the dry run. Review pending migrations and record the current working Worker version before releasing. Substitute your database name for `patch` if changed.

```sh
npm run check:worker
```

Confirm Wrangler prints `--dry-run: exiting now.` The script passes the flag directly to Wrangler. Avoid passing it through `npm exec` because npm can consume the flag and cause a live deployment.

Only for an authorized release, review the remote migration list, apply any approved migrations and deploy.

```sh
node node_modules/wrangler/bin/wrangler.js d1 migrations list patch --remote
node node_modules/wrangler/bin/wrangler.js d1 migrations apply patch --remote
npm run deploy
```

4. Compare [build.json](https://patch.northstarsoftware.com/build.json) with `git rev-parse --short=10 HEAD`. A dirty build carries a `-dev` suffix. Check [health](https://patch.northstarsoftware.com/api/health), run the sample above, then sign in, save, sign out and reopen after signing in. Check that another identity cannot list or open the project. Verify paper scale on the target printer.
5. If necessary, roll back to the recorded working Worker version in Cloudflare after confirming compatibility with the current schema and bindings. Retain D1 data. Use forward-compatible migrations and handle data repairs separately.

See [product scope](spec.md), [implementation stack](stack.md), [license](LICENSE) and [third-party notices](https://patch.northstarsoftware.com/notices.txt).

### Request limits

Patch uses [Workers rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) before database, sign-in and search work. The per-minute allowances for a client IP at each Cloudflare location are 180 API reads, 30 project writes and other authentication operations combined, 10 sign-in starts and 10 lookup requests. Login and lookup have independent counters. A rejected request returns 429 and a 60-second retry interval. A failed limiter call stops the operation with 503.

These counters are approximate. Visitors behind one public IP share them. Static assets stay outside the middleware. Requests still invoke the Worker, so these limits protect downstream services but cannot preserve the account's daily Worker allowance. The separate database reservations remain authoritative for paid searches.
