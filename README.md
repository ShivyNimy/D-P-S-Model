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
The game includes 41 discoverable rooms, including representative classrooms, science and computer labs, library, activity rooms, offices and basement spaces.

### 🎮 Controls
| Key | Action |
|---|---|
| `W` `A` `S` `D` or arrow keys | Move relative to the camera |
| Mouse | Orbit the camera (click the scene to capture the mouse) |
| Mouse wheel | Zoom the camera in or out |
| `Shift` | Run |
| `Space` | Jump |
| `B`, `0`, `1`, `2` | Go to the basement, ground, first or second floor |
| `R` | Return to the fountain plaza |
| `Esc` | Release the mouse cursor to use on-screen controls |

On touch devices, use the on-screen joystick to move, drag the scene to orbit, and use the run and jump buttons.

- Walk through doors to discover rooms; the counter tracks rooms found during the current visit.
- Take the stairs or use the floor selector on the right to travel between floors.
- Room information appears automatically on entry, and the minimap shows your position and facing direction.

## 🚀 How to Run

### Option 1: Local HTTP Server
```bash
cd /home/user/D-P-S-Model
python3 -m http.server 8080
```
Then open http://localhost:8080 in your browser.

### Option 2: Direct Open
Open `index.html` directly in any modern web browser (Chrome, Firefox, Edge recommended).

### Regression Tests
With Node.js 18 or later installed, run:
```bash
node --test tests/campus.test.cjs
```
The tests use the bundled Three.js library with a mocked renderer and DOM, so no additional packages or GPU are required.

## 📐 Technical Details
- **Engine**: Three.js r128 (WebGL)
- **Architecture**: Third-person controller with a camera-relative animated avatar and AABB collision detection
- **Features**:
  - Orbit camera that moves closer when walls or ceilings obstruct it
  - Touch controls and keyboard floor shortcuts
  - Room discovery counter and live minimap
  - Static geometry instancing where supported to reduce draw calls
  - Real-time shadows, ambient and directional lighting, and depth fog
  - Procedurally generated room labels (canvas textures)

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
