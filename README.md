# 🏫 Delhi Public School, Firozabad — 3D Interactive Campus Model

Explore Delhi Public School, Firozabad (Vill. Daulatpur, New By Pass, Bamba Road) in a third-person campus game built with Three.js. Guide a student around the grounds, visit rooms, and discover the campus at your own pace.

## 🎮 Features

### 🏗️ Buildings (Enterable)
- **Main School Building** — 3 floors + basement, H-shaped layout with central courtyard/corridor
  - **Ground Floor**: Nursery to KG classes, Physics Lab, Chemistry Lab, Biology Lab, Wellness Clinic, Admin Office
  - **First Floor**: Classes I–V, Computer Lab, Mathematics Lab, AR/VR Lab, Robotics Lab, Staff Room
  - **Second Floor**: Classes VI–XII (including Science & Commerce streams), Library, **Dance Room**, **Music Room**, Art Room, Senior Staff Room
  - **Basement**: Storage, Multipurpose Examination Hall, Server/IT Room
- **Pre-Primary Block** — Activity Room, KG Classroom, Art & Craft Room, play area with slide & swings
- **Auditorium** — 800+ capacity hall with stage, seating, and performance space
- **Cafeteria** — Dining area with kitchen counter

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

### 🎯 Rooms Included
- ✅ All classrooms (Nursery through Class XII)
- ✅ Basement (Storage + Multipurpose Hall)
- ✅ Dance Room (mirrors, barres, sound system)
- ✅ Music Room (harmonium, tabla, keyboard, seating)
- ✅ Physics / Chemistry / Biology Labs
- ✅ Computer Lab (40+ PCs)
- ✅ Mathematics Lab
- ✅ AR/VR Lab
- ✅ Robotics Lab
- ✅ Library (bookshelves, reading tables)
- ✅ Art & Craft Room
- ✅ Staff Rooms
- ✅ Wellness Room / Clinic
- ✅ Administrative Office
- ✅ Auditorium
- ✅ Cafeteria
- ✅ Pre-Primary Activity Rooms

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
- Building exterior: Cream/beige with DPS red accents
- Roof: Dark red
- Pre-primary block: Warm pastels with colorful accents
- Corridors: Light tile
- Classrooms: Warm wood tones
- Ground: Green lawns, pathways in light stone

---

*"Service Before Self"* — DPS Motto
