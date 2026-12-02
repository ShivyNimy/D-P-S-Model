# 🏫 Delhi Public School, Firozabad — 3D Interactive Campus Model

Explore a third-person 3D interpretation of Delhi Public School, Firozabad (Vill. Daulatpur, New By Pass, Bamba Road), built with Three.js. Guide a student around the grounds, visit rooms, and discover the campus at your own pace.

## Reference and accuracy

The main building's exterior is modeled using the [public school photograph in the companion DPS Firozabad site](https://github.com/ShivyNimy/Delhi-Public-School-Firozabad-/blob/main/assets/campus-main.jpg) as a visual reference: its pale flat roofline, three rows of gridded windows, warm vertical piers and central name board are represented in 3D.

The photograph does not show every side, the dimensions or a floor plan. The interiors, room locations, surrounding buildings and grounds therefore remain illustrative, **not a verified exact replica**. Additional photos from all sides and floor plans are needed to match those details accurately.

## 🎮 Features

### 🏗️ Buildings (Enterable)
- **Main School Building** — three modeled levels and a basement, with representative classrooms, labs, offices, library and activity rooms
- **Pre-Primary Block** — a classroom and an activity room
- **Auditorium** — a hall with a stage
- **Cafeteria** — a separate dining building

These are game spaces; the room allocation and campus layout have not been verified against architectural plans.

### 🏟️ Outdoor Facilities
- Football field with goal posts and markings
- Basketball court
- Volleyball court
- Kho-Kho/Kabaddi ground
- Landscaped gardens with trees
- Central fountain plaza
- Flag pole
- Parking area
- Boundary wall with main gate & guard booth
- Connecting pathways

### 🎯 Places to Discover
The game includes 41 discoverable rooms, including representative classrooms, science and computer labs, library, activity rooms, offices and basement spaces. Discoveries are saved in the current browser when local storage is available.

### ✨ Interactive campus
- Open and close entrance doors, classroom doors and the main gate; their handles and leaves move and solid doors block the way.
- Sit on selected chairs and plaza benches, open teacher and reception drawers, and toggle room lights. Nearby prompts identify the available action.
- Meet three animated students as they walk, pause, sit and wave. Some seats may be occupied.
- Use the elevator at the north end of the main corridor, or continue using the stairs and floor shortcuts. Doors wait for people in their path.
- Explore textured classrooms, landscaped grounds and the updated facade under a sky with drifting clouds. Low, Medium and High graphics settings are available in the HUD; Medium is the default.

### 🎮 Controls
| Key | Action |
|---|---|
| `W` `A` `S` `D` or arrow keys | Move relative to the camera |
| Mouse | Orbit the camera (click the scene to capture the mouse) |
| Mouse wheel | Zoom the camera in or out |
| `Shift` | Run |
| `Space` | Jump |
| `E` | Use the nearby door, chair, drawer, switch, elevator or person |
| `B`, `0`, `1`, `2` | Go to the basement, ground, first or second floor |
| `R` | Return to the fountain plaza |
| `Esc` | Release the mouse cursor to use on-screen controls |

On touch devices, use the on-screen joystick to move, drag the scene to orbit, and use the **RUN**, **JUMP** and **USE** buttons. On desktop, press `Esc` to release the cursor when using the HUD.

- Move close to an object and press `E` (or **USE**) when its prompt appears. Press again to close a door or drawer, turn a light back on, or stand up. A chair needs a clear path and space to move.
- At an elevator landing, press `E` to call it if it is on another floor. Once the doors open, step fully inside and press `E` to ride. The destinations cycle **Ground → 1F → 2F → Basement → Ground**. Wait for the doors to open before leaving.
- Walk into rooms to discover them. The counter and graphics setting persist in this browser when local storage is permitted; `R` resets the player's position, not discoveries.
- Take the stairs or use the floor selector on the right to travel between floors. Room information appears automatically on entry, and the minimap shows your position and facing direction.
- If the scene runs slowly, select **Low** in the HUD to reduce pixel density and disable shadows. **High** increases shadow resolution and pixel density where supported.

## 🚀 How to Run

### Option 1: Local HTTP Server
```bash
cd D-P-S-Model
python3 -m http.server 8080
```
Then open http://localhost:8080 in your browser.

### Option 2: Direct Open
Open `index.html` directly in a modern WebGL-capable browser. A local HTTP server is recommended for consistent asset loading and browser storage.

### Regression Tests
With Node.js 18 or later installed, run:
```bash
node --test tests/campus.test.cjs
```
The tests use the bundled Three.js library with a mocked renderer and DOM, so no additional packages or GPU are required. They exercise room access and discovery, the stairs and all elevator stops, controls and animations, interaction reachability and obstacle safety, graphics settings and persistence. Browser/WebGL checks are still useful for visual and device-specific behavior.

## 📐 Technical Details
- **Engine**: Three.js r128 (WebGL)
- **Architecture**: Third-person controller with a camera-relative animated avatar and AABB collision detection
- **Features**:
  - Smooth camera-relative movement and orbit camera that avoids walls and ceilings
  - Animated player and NPC rigs, interactable objects and a four-stop elevator
  - Touch controls, keyboard floor shortcuts, persistent discoveries and live minimap
  - Static and moving geometry instancing where supported, with a non-instanced fallback
  - Adjustable shadows and pixel density, ambient and directional lighting, fog and a lightweight reflection environment
  - Locally bundled material textures with procedural fallbacks, and generated room-label textures
  - Bundled Three.js, with a CDN fallback if the local library cannot load

## 📍 School Details
- **Name**: Delhi Public School, Firozabad
- **Address**: Vill. Daulatpur, New By Pass (Bamba Road), Firozabad, UP 283203
- **Established**: 2017
- **Campus Area**: ~11 acres
- **Affiliation**: CBSE (Affiliation No. 2133064)
- **Classes**: Nursery to Class XII

## 🎨 Color Scheme
- Main building: Cream walls, sandstone-colored piers and dark window grids
- Main roof: Pale and flat, based on the available photograph
- Other buildings: Warm neutrals with colorful accents
- Corridors and classrooms: Light tile and warm wood tones
- Ground: Green lawns and light stone pathways

---

*"Service Before Self"* — DPS Motto
