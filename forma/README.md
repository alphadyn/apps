# Forma

**Live app:** [Open Forma](https://alphadyn.github.io/apps/forma/)

> Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

A dependency-free, browser-based concept studio for contemporary homes. Resize rooms, place doors and windows, and explore floor plans in 2D and 3D. No account needed.

**[Open Forma](https://alphadyn.github.io/apps/forma/)** · [Local preview](http://localhost:8000/forma/)

[![Forma home design studio: a space for possibility, with an illustrated floor plan.](preview.png)](https://alphadyn.github.io/apps/forma/)

Serve the repository and open the local preview, or launch Forma from the portfolio.

Verify multi-building models, roads, paths, and orientation in the local app when changing those features.

## Desktop and mobile workspace

- The sidebar groups the **Design** canvas views and floor/space controls, **Design details** for rooms, openings and materials, and **Project & sharing** for samples, documentation, settings and **About Forma**. The highlighted canvas view remains selected while dialogs are open or closed.
- Use the sidebar **Add a space** button, canvas **Add** tool, or **R** shortcut to open the same space library for the active floor. The canvas **Add** tool follows the current view: on a property plan it opens the site-feature controls in the inspector, switching to the 2D site plan if needed.
- Desktop keeps the canvas alongside an independently scrolling properties inspector. Tablet and smaller windows use a dismissible navigation drawer, which supports Escape, keyboard focus containment, and tapping outside to close. Shortcuts are available in the navigation.
- On phones, the overview is compact and the canvas uses the available viewport height. Select a room or site item, then tap **Properties** to edit it in a scrollable panel; **Back to canvas** closes the panel without losing the selection. Wider windows restore the side-by-side inspector automatically. On short screens, **Floors & buildings** reveals the floor and building controls.
- Floor and building buttons share a horizontally scrollable row, keeping the canvas accessible when a property has many buildings or floors. Swipe the row or use keyboard focus to reach every option.
- The mobile editor displays the current save state alongside **Properties**. Alignment actions appear when **Select multiple** is active. On narrow screens, swipe the toolbar to reach additional touch-sized controls.
- Touch-sized tool, zoom, navigation, and form controls support dragging rooms/site items and orbiting 3D views with one finger. Use **Pan canvas** to pan and the **+ / -** buttons to zoom. Longer menus, dialogs and inspectors scroll independently; the canvas reserves touch gestures for editing. Native browser page zoom remains available.
- Forms use readable input sizes on phones, dialogs scroll within the screen, and controls respect display safe areas. Extremely short viewports can scroll the workspace to keep controls usable. Resize-triggered drawing updates are coalesced to one per animation frame.

## Sharing in text messages

Share **https://alphadyn.github.io/apps/forma/** in SMS, iMessage, or other messaging apps. The page includes static Open Graph and large-image card metadata, an absolute HTTPS preview-image URL, and a canonical URL so crawlers can build a preview without running the editor.

The preview describes the app, not your current design. Projects stay in your browser; export a `.forma.json` file to share an editable design. The preview image is an illustration, not a screenshot of a saved project.

Metadata changes appear on the public URL after deployment. Messaging apps and recipients' devices may cache earlier previews, and plain SMS or clients with link previews disabled may show only the URL. The preview-image version can be bumped when the image changes; it does not force clients to refresh a cached page preview.

## Designing

- The workspace fits the viewport, with selection, pan, add, dimensions, 3D orbit, undo, redo and layer controls close to the canvas. Drag to orbit in 3D, or use the cube button to reveal rotation and tilt controls. Expand **Design guide** above the canvas for tabs to choose a starting point, set up the property and building, or plan rooms. Press Escape to close the guide or orbit controls. Less-used options are grouped under **More options** and **Doors, windows & furniture**. Starting or opening another design replaces the draft only after confirmation, so export a backup if needed.
- Building and floor choices share one row above the canvas when space allows. Select a room on the plan or browse rooms from the guide; room properties open on mobile too. An empty floor offers an **Add a space** shortcut.
- The guide links to the existing room floor finishes, wall-shape controls, doors and windows, ceiling height, and roof controls. Wall and ceiling finishes are not editable. Furniture and fixtures are illustrations based on space type and cannot be individually placed or configured; the floor layer can be shown or hidden.
- The workspace opens in the whole-property 3D view, showing the default concept or an applied design restored from this browser. Use the floor and view controls to switch to a floor plan or another view. Start a blank home from the starting point above the canvas or through **Project settings → Start a new, blank project**.
- The default **2710 Modern** is the earlier concept, also available as **The 2710 Modern** under **Sample designs**. The newer **2710 Thumbnail Concept** remains available there, with a slab-paved entry walk, numbered sign, projecting roof bands, covered side patio and glazed balcony. Both are illustrative, not verified reconstructions; the image does not establish a floor plan or dimensions. In the thumbnail concept, roof bands, patio cover and sign move with the house but do not resize when rooms or ceiling heights are edited, and are not individually editable. Existing saved projects are not replaced automatically.
- Add 17 types of spaces: bedrooms, bathrooms, kitchens, living and dining rooms, staircases, offices, utility rooms, terraces, hallways, closets, pantries, laundries, garages, entries/foyers, storage rooms, and balconies. **Add a space** opens the full library.
- Select rooms to edit names, dimensions, positions, and floor finishes. Drag rooms in 2D with half-meter snapping. The selected room's width and depth stay visible and update live as you move its walls or corners.
- In a 2D floor or property plan, choose **Select multiple** to reveal alignment controls, then click or tap items (or focus them and press Enter/Space). Choose Left, Center X, Right, Top, Center Y, or Bottom to align their bounding boxes to the selection's outer edge or center. Click selected items again to remove them; choose **Select multiple** again or press Escape to return to individual editing. Rooms must be on the active floor. Alignment may create overlaps and does not change item sizes, except that a driveway remains connected to the street and changes depth when its rear edge moves. Invalid alignment is rejected as one operation; a successful alignment is one undoable edit and must be applied to save.
- The space inspector groups **Add to this space**, editable room properties, and **Walls & corners**. **Update space** updates the draft room properties; the top-bar **Apply changes** saves the full draft in this browser. Keyboard guidance stays collapsed until needed. Selecting an opening shows its width, height, and wall offset with an **Edit specifications** action.
- In 2D, drag a selected room's square wall handles to expand or contract perpendicular to the wall, or its round corner handles to reshape it. Movement snaps to 0.1 meters in metric units or 3 inches in imperial units; focus a handle and use arrow keys for the same increment, or Shift+arrow for five times that amount. The opposite wall stays fixed and the room's dimensions and origin update automatically.
- **Keep right angles** is on by default. Rectangular rooms stay rectangular when dragging walls or corners or adjusting them with arrow keys; corner resizing moves both adjoining walls and fixes the opposite corner. Whole-room movement leaves the shape unchanged. Turn this option off for free-form corner reshaping. Existing nonrectangular outlines remain freely editable. In shared mode, affected rectangular neighbors also stay rectangular, so moving a partial shared edge can shift their entire adjoining wall.
- Enable **Adjust adjoining rooms** in **Space properties** to also reshape touching rooms on the active floor. Partial shared edges gain matching corners at junctions; disconnected rooms and other floors are unchanged. This option is off by default, so existing single-room editing remains available.
- Add or remove corners for custom outlines of up to 12 corners. Rectangular wall resizing retains door/window specifications when they still fit. Remove specifications before making a host room nonrectangular. Invalid edits (including too-small rooms, crossing walls, excess corners, or openings that no longer fit) are rejected with an error; invalid drags roll back the entire gesture. Each valid drag is one undoable edit and stays pending until **Apply changes**.
- Each building can have up to eight floors. Use the floor controls above the canvas to add or switch levels in either 2D or 3D, or use the sidebar. Floor removal supports undo.
- Explore the active floor in 2D or an axonometric 3D concept view with partial-height walls, material-specific floor detailing, and room-appropriate illustrative furniture.
- Pan, zoom, fit the plan, and toggle dimensions, furniture, labels, and the grid. Close the **Layers** menu with Escape or by clicking outside it.
- Undo and redo up to 60 project edits. Shortcuts are available at the bottom of the workspace.
- Design edits stay pending until **Apply changes**; **Revert** discards everything since the last apply. Reloading also discards pending changes after a confirmation.
- Settings include the project name, design language (project metadata), and ceiling height (reflected in the axonometric wall study).
- Choose metric or imperial units when starting a new project or in **Project settings**. Measurement fields, dimensions, areas, drawings, schedules, and keyboard-step guidance follow the selected units and display at most two decimal places. Changing units in settings immediately converts the editable ceiling and parapet values. Unedited fields retain their stored precision; project files continue to store measurements in meters, and drag and keyboard increments retain their meter-based precision. Displayed imperial keyboard steps are approximate.

## Sample home designs

Open **Sample designs** in the sidebar (inside the navigation menu on mobile), or **Project settings → Browse sample home designs**. The gallery includes fourteen independent, editable concepts:

| Design | Total floor area | Bedrooms | Bathrooms | Floors | Design approach |
| --- | ---: | ---: | ---: | ---: | --- |
| The Pocket Retreat | 80 m² | 1 | 1 | 1 | Compact minimalist home with a garden deck |
| The Garden Bungalow | 150 m² | 2 | 1 | 1 | Single-level plan with a central hall |
| The Courtyard House | 205 m² | 3 | 2 | 2 | Original compact family-home concept |
| The Terrace Townhouse | 252 m² | 3 | 3 | 3 | Narrow-lot home with a balcony and roof terrace |
| The L-Shaped Residence | 248 m² | 3 | 2 | 1 | Separate social/private wings framing a terrace |
| The Family Pavilion | 450 m² | 4 | 4 | 2 | Double garage, guest suite, and stepped upper floor |
| The Urban Duplex | 240 m² | 3 | 3 | 2 | Compact single-family two-storey home with a laundry |
| The Garden Duplex | 364 m² | 4 | 4 | 2 | Guest bedroom, garage, garden terrace, and upper balcony |
| The Palm Maisonette | 176 m² | 2 | 2 | 2 | Private ground-floor entrance, garden deck, and balcony |
| The Terrace Maisonette | 288 m² | 3 | 3 | 2 | Guest bedroom, upper lounge, and L-shaped sky terrace |
| The Horizon Mansion | 720 m² | 5 | 6 | 2 | Triple garage, guest suite, and broad upper balcony |
| The Grand Courtyard Estate | 1,088 m² | 6 | 7 | 3 | U-shaped garden court, cinema, wellness studio, and roof terraces |
| The Roof Garden Family Home | 360 m² | 3 | 3 | 3 | Two living levels plus a stair-accessed, railed roof garden |
| The Skyline Family House | 511 m² | 4 | 4 | 3 | Guest bedroom, garage, balcony, and rooftop outdoor zones |

Here, **duplex** means a single-family home across two storeys, not two separate dwellings. The maisonettes are self-contained two-level homes with private ground-floor entrances. Mansions offer larger rooms, additional suites, and dedicated leisure spaces.

Areas include terraces, balconies, stairs, and garages; they are not conditioned-area measurements. The gallery computes metrics from the same project data used in the editor.

**Explore design** opens a preview with a whole-house 3D concept, property site plan, and a cutaway of each floor. Viewing or canceling does not change the workspace. **Use this design** opens a fresh copy for editing; it replaces the current local workspace only after that confirmation. Download a backup using **Back up current design** first if needed. Undo restores the previous project until reload.

All rooms, floor finishes, floor levels, and lot settings can be edited, saved locally, exported, and reopened like any other project. Opening the same sample again starts from its original layout rather than previous edits. Existing saved projects and the original startup concept are not automatically changed.

## Doors, windows, and gates

Open **Doors, windows & gates** in the sidebar, **Doors & windows** in a selected indoor room's inspector, or **Gates & opening specifications** in the property inspector.

- Add a door or window and choose its room/floor; gates attach to a lot boundary.
- To add directly to a space, select an enclosed rectangular room on the plan or in **Rooms & spaces**, then choose **Add door** or **Add window** under **Add to this space** in the inspector. The placement editor opens with that room preselected. Choose a wall and position, adjust specifications, and save to return to the plan with the new opening selected for moving or resizing. Canceling leaves the design unchanged. Outdoor spaces and custom room outlines do not support door/window specifications.
- Custom indoor outlines keep the Add buttons visible but disabled with an explanation. If extra corners lie on an otherwise rectangular perimeter, choose **Remove extra corners** to enable the buttons without changing the room's shape, area, or position. This is an undoable edit; nonrectangular rooms are never automatically converted.
- Click an edge in the placement preview, or select north/east/south/west and enter an offset. North is the top plan edge; the street is south. Offsets run left to right on north/south walls, and top to bottom on east/west walls. Doors and windows follow their room when it moves; gates stay on the lot.
- Specify width, height, window sill height, operation/style, timber/aluminum/steel/glass material, and glazing. Door styles include hinged, sliding, double, and pivot; windows include fixed, casement, and sliding; gates include swing, sliding, and double.
- The preview updates without editing the project. **Save door/window/gate** adds the specification to the current draft and shows it on the main plan; choose **Apply changes** to persist it locally. Closing or going back without saving discards form edits.
- The specification schedule lists all features with their host, dimensions, offset, sill, style, material, and glazing. Select an entry to edit or delete it. In property views, click a specified feature (or focus it and press Enter) to reopen its editor. Dragging in 3D still orbits; only a click opens the editor.
- In the **2D floor plan**, click a specified door or window (or focus it and press Enter/Space) to select it without opening a dialog. Only the selected opening shows a center move handle and two end handles. Drag along its current wall to move it; drag either end to change the width while keeping the other end fixed. Width is shown beside the handles and the inspector shows its dimensions and offset. Choose **Edit specifications** for exact offset, width, height, sill, room, and wall settings. Press Escape or choose **Back to room** to deselect.
- Focus an opening or its handles with Tab and use arrow keys along the wall for 0.1-meter adjustments, or Shift+arrow for 0.5 meters. Pointer movement also snaps to 0.1-meter increments (including in imperial display). Openings stay on their host wall; use their specification editor to change walls or rooms. Gates and property views keep their existing specification-editor interaction.
- Moving and resizing enforce wall limits, minimum/maximum opening widths, and overlap checks, including openings on the opposite face of a shared wall. Invalid drags restore the original opening and show an error. Cancellation also restores the original; each completed valid drag is one undoable edit, pending until **Apply changes**.
- Features appear in floor plans, the ground-floor site plan, and relevant visible 3D walls. Floor cutaways show openings on the retained far walls with vertically scaled heights, matching the partial-height wall study. Whole-house views show actual specified dimensions; internal openings are not visible through closed exterior walls. Gates appear in property views, not individual floor plans.
- Rooms without specifications retain illustrative auto-generated openings. Specifying an opening replaces those decorations for that room; removing its last specification restores them. These defaults are not entries in the specification schedule.

## Architectural documentation

Open **Documentation** in the sidebar for a project-derived drawing and schedule set:

- Generate north, east, south, and west concept elevations from exterior room edges, floor heights, and specified door/window placements. Rooms without opening specifications retain the same illustrative north-facing window and south-facing door conventions as the plan.
- Generate an A–A or B–B building section. Move the cut position to inspect spaces intersected across all floors.
- Review a room schedule with level, type, area, dimensions, and floor finish, or an opening schedule with host, location, size, and specification.
- Download drawings as SVG or schedules as CSV for design discussions and further drafting.

Documentation reflects the current editable project, including floor names, room changes, and specified openings. Drawings use uniform project ceiling heights and schematic geometry; they are not construction documents, code-compliant elevations, or engineering details.
- Validation rejects overlapping openings on the same physical wall (including opposite sides of shared walls), invalid dimensions/references, spans exceeding the host edge, and openings above the ceiling. Adjust or delete specifications before shrinking a host room/lot or lowering the ceiling. Deleting a room/floor also removes its attached specifications; Undo restores both. Duplicating a room copies its space/finish, not its opening specifications.
- Specifications are included in JSON save/export/upload and visible features in SVG export. Existing saved designs without specifications remain compatible. Up to 400 specified features are supported.

These are illustrative product specifications, not certified fabrication, structural, glazing-performance, fire-safety, or security details.

### Boundary fencing

Open **House & property → Edit property → Boundary fencing** to show/hide the perimeter fence and set its height (0.5–4 m), slatted/solid style, and material. Fencing wraps all four lot boundaries in both site and 3D views, with gaps at every specified gate. It rotates with the model and is included in SVG and JSON exports.

For designs without explicit fence settings, adding a gate also shows a default 1.8 m slatted steel fence. Ungated legacy designs keep their previous unfenced appearance. An explicit disabled setting stays off even when gates are present. This is conceptual boundary treatment, not a boundary survey or certified security enclosure.

## Rooftop terraces

All 14 sample designs include curated flat-roof finishes and capped parapets. The collection demonstrates membrane, gravel, and paver roofs; timber, tile, and concrete outdoor floors; and glass, metal, and solid railings on elevated balconies and terraces. Ground-level garden terraces remain open to the garden. Gallery previews and newly opened sample copies use these settings; existing saved designs are not modified.

The two rooftop family-home samples include aligned stairs to a separate roof level, an enclosed stair/lobby, outdoor terrace zones, and example door/window/gate specifications. The Roof Garden Family Home pairs timber decks with metal railings and gravel roofs; the Skyline Family House uses tiled outdoor spaces, glass railings, and roof pavers. The roof level counts as a floor in the overview and its terrace area contributes to total floor area.

For your own design, add a floor, add **Terrace** spaces on it, and name them as rooftop zones. Add a staircase aligned with the floor below and an enclosed access room as needed. Select any terrace or balcony, enable **Show concept railing**, and choose its style and height. Choose **Update space**, then **Apply changes** to save. Railings appear on exposed outdoor edges in the plan and 3D views, rotate with the model, and are included in saved designs and SVG exports. Removing the checkbox hides the railing without discarding its style and height.

Roof access, edge protection, loading, drainage, waterproofing, staircase geometry, and structural support require professional design; the app does not certify these.

### Outdoor finishes and flat roofs

- Select a balcony or terrace and set **Floor finish** to timber decking, limestone tile, concrete, or oak. The floor cutaway and property 3D view share the same finish detailing, clipped to custom room outlines. Outdoor slab edges have an illustrative 0.18 m thickness.
- **Outdoor edge protection** offers glass panels with posts, metal balusters, or solid masonry. Height is editable from 0.6 to 1.8 m (or its equivalent in feet). Shared edges and edges against adjacent rooms are omitted, including on custom-shaped outdoor spaces. These ranges are visual modeling limits, not safety/code recommendations.
- In **Project settings**, or **House & property → Roof finish & parapets**, choose a light membrane, gravel ballast, or roof pavers. Enable exposed-edge parapets and set their height from 0.2 to 1.2 m. The finish applies to enclosed-room flat roofs throughout the house.
- Roof edges have an illustrative 0.18 m fascia. Parapets have 0.12 m thick walls, base flashing, and segmented, overhanging coping caps; gravel ballast uses varied stone sizes and tones rather than a repeating dot grid. Edge details follow exterior roof edges, omit shared interior edges, and split around upper-floor footprints so they do not pass through upper rooms or roof decks. Turn off **Show full-height walls & roofs** to hide both roofs and their edge details for the open-top study.
- Railing and parapet heights contribute to the property height and 3D framing. Controls follow the selected measurement system; saved dimensions remain in meters. Duplicating an outdoor space preserves its finish and railing settings.
- Settings participate in undo/redo, **Apply changes**/**Revert**, JSON save/open, and current-view SVG export. Existing designs without these optional settings retain their 1.1 m glass railings and membrane roofs without parapets.

## House, lot, and property

Select **House & property** in the sidebar, or **Property** above the canvas:

- **Site plan** shows the entire rectangular lot, ground-floor spaces, dashed upper-floor footprints, landscaping, driveway, street frontage, and lot dimensions.
- **3D view** assembles every floor at its actual level into one contemporary exterior concept on the lot, with shaded facades, framed glazing, a finished roof surface, and layered landscaping. Windows, roofs, deck surfaces, shadows, trees, and paving are illustrative, not construction details. Toggle **Show full-height walls & roofs** for an open-top study, or select a floor to edit its interior.
- Use **Buildings** above the canvas, or select a building on the site plan or 3D view, to focus it. Choose **Edit floors & spaces** to enter its interior; this creates a ground floor for an unconfigured detached building. Use **Property** or **Whole property** to return and select another building. Site-plan controls edit each building's position, dimensions, and conceptual exterior height. The exterior is shown as a shell independently of the floor count; floors are edited and viewed individually.
- Detached-building room coordinates are relative to that building's footprint. New spaces start at their standard size or the footprint size if smaller. Changes that would place any space outside the footprint—including resizing the building—are rejected. Overlapping spaces are not checked. Project statistics and room/opening schedules include all buildings; elevations and sections show the main house only.
- Full-house roofs are opaque and exterior walls join at floor elevations, keeping the closed exterior solid as you rotate or tilt. Only the open-top study intentionally exposes the interior.
- **Edit property** controls lot width/depth (8–200 m), the house origin, street name and width, front-street visibility, landscaping, and the driveway. These controls are also available through project settings.
- In **Edit property**, set North in degrees clockwise from the top of the unrotated plan, and set the property orientation. Orientation rotates the complete site view in 2D and 3D without changing site coordinates; floor plans remain unrotated, and wall/gate side names refer to the unrotated plan. The North marker follows both settings.
- In **Property → Site plan**, use **Add site feature** to add roads, paths, trees, a driveway, guest houses, boys' quarters, security houses, detached garages, or other named buildings. Select a feature to edit its position and dimensions or remove it. Roads and paths are rectangular segments that can be combined to make routes inside or outside the lot, within 200 m of the lot origin. They appear in 2D, 3D, and property SVG exports; they do not automatically connect to other features. Detached buildings have editable interiors and are shown as rectangular exterior masses; their type, name, width, depth and height can be changed. Adding a tree turns landscaping on, and adding a hidden driveway restores it.
- Drag the whole house or a site feature to arrange the site. Click a feature in the 2D site plan to select it, then drag its square handle to resize it: trees change canopy radius, buildings, roads and paths change width and depth, and driveways change width and the rear edge while remaining connected to the front lot boundary. Focus the item or resize handle and use arrow keys for 0.1 m adjustments along the unrotated property axes, or Shift+arrow for 0.5 m; tree radius changes with left/right arrows. Dragging snaps to 0.1 m and is undoable. The **Arrange your property** inspector offers exact positions and dimensions in the selected measurement system, including building height; on mobile, it opens when a feature is clicked. Use the floor buttons to edit individual rooms; the property 3D view keeps its existing orbit and floor-selection behavior.
- Select the house on the site plan to drag or size its dashed **planning outline**. Its initial bounds follow the rooms; once resized, it is saved independently and moves with the house. The outline is a 2D planning guide only: it does not change rooms, walls, 3D geometry, or the calculated building footprint. Exact outline dimensions are available in the inspector. On the site plan, select a gate to drag it along its boundary or resize it with its end handles; use its inspector to edit other specifications.
- Click the empty lot to select it and drag its corner handle to resize the property, or enter exact dimensions in the inspector. The lot defines the site origin, so reposition the house and features rather than moving the lot itself. Lot changes must still satisfy the existing site and gate constraints.
- Site drags snap to 0.1 m and form a single undoable edit. Escape or a cancelled drag restores the starting layout; invalid moves restore it with an error. **Apply changes**, **Revert**, undo/redo, and JSON save/open include the layout. The same positions appear in 3D and current-view SVG exports.
- Moving the house changes the shared origin of all floors and their openings, not individual room coordinates or boundary gates. Trees and the driveway stay where placed. The first move stores the generated landscaping as explicit positions; older designs keep automatic landscaping until edited.
- Site alignment uses tree canopy bounds, detached-building bounds, and the bounding box of all house floors (including outdoor spaces). A house needs at least one space to align. The driveway's bottom edge cannot be moved away from the street; center alignment adjusts its rear edge instead.
- Tree canopies and detached buildings must fit inside the lot. The driveway's rear-left corner moves while its front remains connected to the street; it must fit within the lot with positive depth. New features initially appear at the rear-left of the lot and can be moved. House placement outside the lot remains allowed with the existing warning. Feature overlaps, driveway access, and setbacks are not automatically resolved. Hiding landscaping or the driveway preserves its layout; lot resizing must still contain stored features.
- House X/Y offsets locate the common origin of every floor relative to the left/rear boundaries. Room X/Y positions stay relative to the house origin. The street is along the front/bottom boundary.
- The overview reports lot area, building footprint, site coverage, and main-house height. Footprint is the union of enclosed room projections across all main-house floors and detached building masses, excluding terraces and balconies; overlaps count once for this metric. Floor area and room counts include detached-building interiors.
- Rooms extending beyond the property boundary remain visible and trigger a warning. This is not a setback, boundary survey, or zoning compliance check.
- Zoom, pan, fit, dimensions, and labels work in property views. SVG exports capture the chosen floor or whole-property view; JSON includes the lot settings.

## Rotating the 3D model

Both floor cutaways and whole-house property views support orbit rotation:

- In **3D view**, use the default select tool (**V**) and drag with a mouse or one finger to rotate horizontally and tilt vertically. The near side of the model follows the pointer: dragging right turns it right, and dragging down tilts it down. Rotation works when starting on the house or the canvas; a drag does not edit rooms or navigate to another floor.
- Use the **Rotate** and **Tilt** sliders for precise angles. Sliders also support keyboard arrow keys. Horizontal rotation wraps through 360 degrees; tilt is limited to 10–80 degrees to keep the model upright.
- A click/tap without dragging still selects a room or opens a floor for editing. Choose **Pan** (**H**) to move the canvas instead of orbiting.
- **Reset** in the 3D orbit panel restores the default 45-degree rotation, 30-degree tilt, zoom, and canvas position. **Fit to canvas** resets only zoom and pan, retaining rotation.
- The north indicator follows the camera. Exterior facades, windows, surface ordering, and the property all rotate with the model.
- The current angle is shared between floor/property views for this page session. Rotation is view state: it does not change the design or create undo entries, and it resets on reload or opening a saved design. An SVG export captures the current angle.

## Saving and export

Edits remain pending until you choose **Apply changes**, which saves the current design in this browser. **Revert** discards every change made since the last apply. Reloading the page also discards unapplied changes and prompts before leaving when a draft is pending. Undo and redo help refine pending edits; applying or reverting starts a fresh edit history. Save failures are shown in the workspace; download a JSON backup if browser storage is unavailable. **Export** downloads either the current SVG canvas view or a complete editable `.forma.json` project.

### Upload a saved design and continue

1. Select **Open design** in the top bar (the upload icon on smaller screens), or **Project settings → Open project**.
2. Choose a `.forma.json` / `.json` file, or drop one onto the upload area. Files must be at most 1 MB.
3. Review the project name, file name, floor/space counts, floor area, and lot dimensions. The current workspace is unchanged during preview or if validation fails. A backup action lets you download the current design before replacing it.
4. Select **Open & continue**. The design becomes an editable draft. Choose **Apply changes** to save it to this browser or **Revert** to return to the last applied design.

Import validates file size, identifiers, room dimensions, lot settings, and supported settings. Older projects without property settings are upgraded with a default 26 × 32 m lot without changing their floor plans. Images, SVG exports, PDFs, and external CAD files cannot be imported as editable designs.

The Forma logo reloads the locally saved workspace. No accounts or backend are required. Google Fonts provides optional typography; system sans-serif fonts are used if unavailable.

## Scope

This is a conceptual planning tool, **not construction or permit documentation**. Wall thickness, openings, furniture, and site landscaping are illustrative. Specified openings are checked for span, height, references, and mutual overlap, but the app does not check building regulations, structural safety, accessibility, circulation, general room collisions, or staircase compliance. Floor area is the sum of room outlines across all floors, including terraces and stairs; overlapping areas count separately. Work with licensed professionals before construction.

## Preview

Preview the UI with the repository's **Preview apps portfolio** VS Code task.
