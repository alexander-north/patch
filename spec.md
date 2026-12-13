# Patch

**Plan the wiring, raise the desk and find the cable that comes up short before buying it.**

Patch is a desk and cable planner for people with several displays, computers, hubs and peripherals. Its first version combines a port diagram, a measured 3D desk and a printable wiring packet. [Implementation stack and team plan](stack.md)

## The first session

Start with a floor-standing PC, a standing desk and a display on an adjustable arm. Paste a list of model names, confirm the matches and put the equipment on the desk. Connect the display to the PC, route its cable through the arm and tray, and enter the length of the cable already on hand.

Press **Extend**. Watch the desk rise in front and side views while the tower stays put. When the route outgrows the cable, select the warning to highlight its path. Turn on **X-ray**, move a clip and replay the motion. Print the revised routing sheet and matching labels for both cable ends.

## V1 · Three views of one setup

| View | Main question | What the user can do |
| --- | --- | --- |
| **Schematic** | Which ports connect, and what limits the connection? | Place illustrated devices on faint graph paper, connect ports, inspect cables and trace dependencies. Moving a symbol rearranges the diagram only. |
| **Workspace** | Where will it fit, and will the cables reach? | Position simplified equipment at scale, set attachment points, route cables and exercise moving parts. Physical changes update the length estimates. |
| **Blueprint** | Can I reconnect this from paper? | Choose sheets, inspect the current revision and print a wiring map, physical views, cable schedule and labels. |

A device, port or cable keeps its ID across all three. Selecting cable C07 highlights the same connection everywhere. Its schematic curve is illustrative. Only its physical route contributes to the length estimate.

### Equipment and specifications

- Accept a model name, several lines of hardware, quantities such as “2 × Dell S2721QS”, or a generic device. A profile can have several independently positioned instances. Save and reopen the complete project under a real account.
- Prefer a known profile. For a new model, use Perplexity to find manufacturer specifications. Show candidate matches, links, any qualifications and missing fields. Let the user correct the result or proceed manually. Keep unconfirmed values visible as unknowns.
- Separate the product record from its shape. Use **one standard low-polygon model per device category**. Start with a mouse, keyboard, monitor, monitor arm and rectangular standing desk. Simple boxes with port markers cover a tower, dock, hub, laptop, speakers and power strip. Reuse the same shapes at appropriate dimensions.
- Make the shapes look hand-drawn with pencil contours, white surfaces, minimal detail and a light grid. No image generation or model-specific meshes. A known enclosure size can scale a standard shape. Generic port locations remain approximate and editable.
- Select a device to see dimensions, ports, input and output roles, supported modes and power details where known. Select a cable to see its endpoints, installed length and ratings alongside what this connection needs.

### Fixed cameras and linked editing

Use a single 3D scene. The default four views are **front, back, side and three-quarter**. The user chooses which fixed angle appears in each pane. There is no free orbit.

| Layout | Interaction |
| --- | --- |
| Four panes | See all four angles together. A pane's expand button opens it full size. |
| Two panes | Choose left/right or top/bottom and assign an angle to each. |
| One pane | Work at full size. Restore the previous split or grid without losing the selection or angles. |

Click an object to select it across the workspace. Moving a keyboard in one pane updates all others continuously. Surface-mounted objects stay on their support. Front and back views can move an object laterally, side view adjusts depth, and the angled view can place it on the desktop plane. Provide numeric controls for hidden axes and exact offsets.

**X-ray** fades the desktop and other occluding surfaces. Keep port markers, clips, the tray and the selected cable legible. Use a heavier line and a text status for the selected run so the diagram works without colour.

### Movement and level-one routing

1. Set desk width, depth, top thickness, minimum height, maximum height and current height. **Extend** and **Contract** animate to their limits. Allow stopping at an intermediate position. Keep floor objects and wall outlets fixed. The top, clamp bases, mounted tray and their attached equipment travel together.
2. Rotate the standard monitor arm with a constrained joint control. Its attached display, port and clips follow the joint. Turning an arm changes its geometry without moving the camera.
3. Snap cable ends to ports. Add, reorder or remove intermediate anchors on the arm, desk edge, grommet, clips or tray. Each anchor belongs to the object it follows. Allow different anchors on the same cable to move independently.
4. Sum the 3D distances between consecutive anchors. Add a visible, adjustable allowance for service slack and bends. Compare against installed length. Use rounded strokes for drawing only. This estimate assumes a clear path between anchors.
5. Show current length, longest checked length, allowance and remaining margin. Distinguish **short**, **reaches without requested slack**, **fits** and **unknown**. Identify the desk height and arm pose associated with the worst checked result. Recompute after edits.

For a fixed arm and a desk that travels vertically, compare both height limits. For rotating arms, check intermediate angles as well. Label the longest sampled run as an estimate. Do not promise clearance for untested poses or account for collisions, stiffness or gravity.

**Illustrative check.** A 2.50 m cable follows a 2.20 m seated route and a 2.70 m standing route. With 0.15 m service allowance it needs 2.85 m at full height. Report a 0.20 m physical shortfall and a 0.35 m gap to the preferred length. A 3 m cable clears that length requirement. Electrical compatibility is a separate check.

### Connection analysis

Start with occupied ports, connector families, direction, tracing a peripheral back to a host and highlighting everything affected by disconnecting a hub. Distinguish a confirmed conflict from incomplete evidence.

Show requested resolution, refresh rate, colour depth, compression, USB data rate and power separately when relevant. Compare source, intermediate devices, cable and destination. Explain which link constrains the result. A connector shape alone cannot establish support. For USB depth, count known hub stages along a path, including documented internal hubs. If internal topology is missing, report the known minimum.

Useful cases for expanding coverage include two displays attached to a WD22TB4 on macOS, a G3223Q at 4K/144 Hz, and a keyboard receiver behind a switch and hub. Preserve the relevant source and host conditions with any specific rule.

## Print packet

| Sheet | Contents |
| --- | --- |
| Workspace | Selected fixed views, equipment IDs, desk limits and critical arm pose. |
| Wiring | Port-to-port schematic with cable numbers and endpoint labels. |
| Cable schedule | Connector pair, required capabilities, installed length, longest checked route, allowance and shortfall. |
| Routing | X-ray paths with ordered attachment points. Include which anchors move. |
| Labels | Two matching labels per cable with ID and opposite endpoint. Print at actual size. |

Include project name, revision, measurements and a legend. Keep text readable in monochrome. Equipment inventories and a guided reconnection sequence can follow later.

## Delivery priorities

**First sprint.** Sign in, save and reopen a small setup, place a stock desk, arm, monitor and tower, connect one anchored cable, animate desk travel, see the shortfall in linked views and print the schedule. Start with a pair of fixed cameras and the single-pane toggle. Protect this workflow if live lookup or broad device coverage slips.

**Complete V1.** Include the four-pane grid and both splits, X-ray, arm rotation, live specification lookup with manual fallback, reusable device profiles, editable schematic, basic checks and the full print packet.

**Later.** Operating modes, automatic rerouting, bandwidth and power-budget optimization, measured USB topology imports, community profiles and physical slack simulation. Device-specific 3D reconstruction is a distant possibility.

## Acceptance walkthrough

Reopen the saved project in a fresh session. Move a keyboard, rotate an arm and raise the desk. Confirm all visible panes agree, fixed equipment stays put and the cable warning updates. Moving the schematic icon alone must leave lengths unchanged. Switch layouts and print. The cable IDs, endpoints, longest checked lengths and warnings must match the editor.
