# Patch · Implementation stack

## Common foundation

Build a standalone TypeScript application with a single deployment. The product plan lives in [spec.md](spec.md). These are design choices for a future build. No dependencies, accounts or cloud resources are provisioned by this document.

| Area | Choice | Responsibility |
| --- | --- | --- |
| Starter | [Cloudflare React Router + Hono](https://github.com/cloudflare/templates/tree/main/react-router-hono-fullstack-template) | Use its React, Vite and Worker wiring. Check the template at kickoff. [React + Vite + Hono](https://github.com/cloudflare/templates/tree/main/vite-react-template) is the lighter fallback. |
| Interface | React, React Router, Tailwind CSS, [shadcn/ui](https://ui.shadcn.com/docs/components), Lucide | Add only the controls in use. Verify shadcn setup. Give the main workspace its own typography and interaction design. Pair colour with labels, line styles or symbols. |
| API | Hono on Cloudflare Workers, Zod | Serve the UI and same-origin API together. Validate user changes and provider responses. Keep provider credentials on the server. |
| Storage | Cloudflare D1, optional R2 | Store ownership, revisions, editable documents and preferences in D1. Add object storage only when retaining a file serves a user need. |
| Identity | x-auth via OIDC, with hosted auth as a fallback | Use x-auth once a clean checkout can install the SDK and a new user can complete public signup, login and return to the deployed app. Otherwise choose a working hosted provider such as Supabase Auth. |
| Output | Dedicated print layout, browser print and Save as PDF | Render from the same saved or explicitly selected revision as the editor. Use readable monochrome output, Letter and A4 margins, and intentional page breaks. |
| Delivery | Wrangler, GitHub and a stable public URL | Keep example settings free of secrets. Document local setup, bindings, migrations, callbacks, deployment and known limits. |

The identity provider establishes who signed in. The application maps the verified issuer and subject to its own user, owns the session and checks access on the server. A public reader gets only the published representation. Use a second account during review to check editing boundaries.

Keep calculations in plain TypeScript so the editor, previews and print layout can use the same rules. External services supply suggestions or source material. Preserve a useful manual path when they fail. For open source, document how to configure independent credentials and retain the attribution required by reused components.

## Patch implementation

**Keep the project independent of the renderers.** One saved document links device instances, specification profiles, ports, cables, placements, anchors and mechanical constraints by ID. Keep diagram coordinates, physical measurements and panel layout separate. Pin profile revisions so a catalogue correction cannot move an existing setup without review.

| Area | Proposed approach |
| --- | --- |
| Schematic | [React Flow](https://reactflow.dev/learn/customization/handles) with illustrated SVG nodes, one handle per port and selectable custom edges. Derive the display from the project. |
| Physical scene | [Three.js](https://threejs.org/docs/) with simple reusable primitives and edge lines. Use millimetres in 3D and convert at the display boundary. Parent objects and clips to the relevant moving frames. |
| Routing | Plain TypeScript transforms produce world-space anchors. Sum segment lengths before rounding. Check desk limits and intermediate arm poses. Keep the adjustable slack allowance separate. |
| Analysis | Traverse the port graph through explicit internal links. Preserve the evidence behind every warning. A device can have physically adjacent ports that do not forward the same signal. |
| Specification lookup | Use [Perplexity Search](https://www.perplexity.ai/api-platform/search-api) from the Worker. Prefer manufacturer domains and manuals. Store links, model variants, qualifications and user-confirmed values. Use structured extraction if needed. |
| Printing | Generate linework, a schematic and tabular schedules from a single project snapshot. Reuse stable cable IDs in labels. Include scale checks for label stock. |

Use one Three.js scene with orthographic cameras at fixed orientations. A single renderer can draw into separate rectangles in one canvas. Draw only visible panes and update them on the same frame. A pointer event belongs to the pane under the cursor. Use that pane's bounds and camera for picking, then update the shared object once. Store view layout separately from physical geometry.

Use white faces, dark silhouette edges and a few fine construction lines. Hide triangulation. Keep line weights stable while moving. Select by object ID across views. Use the same projection definitions for printable linework with vector labels and dimensions. Avoid screenshots of the editing controls.

Update motion and length estimates locally on each visible frame. Save the final state of a drag or animation. A height change should never trigger a lookup. Motion confined to the desk leaves cables with both endpoints and every anchor on the same rigid assembly unchanged.

**Provider boundary.** A Perplexity account and server-side key are needed for live lookup. Send only the model query. Deduplicate repeated devices, limit signed-in requests and cap provider spending. Review before applying. A device profile can work without a photo, exact port coordinates or any generative rendering. Manual entry remains available without credentials.
