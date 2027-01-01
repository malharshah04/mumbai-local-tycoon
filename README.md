# Mumbai Local Tycoon

Run Mumbai's Western line in 3D, from Churchgate to Borivali. Set the timetable, buy trains, work the signals, get through the monsoon, and drive the trains yourself.

**Play online: https://malharshah04.github.io/mumbai-local-tycoon/**

![A local train in the city, with the game's name board](assets/title.jpg)

| Run the line | Drive a train |
| --- | --- |
| ![Two trains pass near Bandra, with the timetable open](assets/line.jpg) | ![The view from the cab near Kandivali](assets/drive.jpg) |

This is the first version. More lines and modes are [on the list](#what-comes-next).

## Features

- **The line.** All 22 stations, placed by their real map positions over 34 km, with two slow and two fast tracks.
- **Trains.** 12-car, 15-car and AC locals. Each has its own price, room and running cost.
- **Timetable.** Choose slow or fast, where trains turn back, and how often they run in and out of rush hour.
- **Signals and track changes.** Red, yellow and green signals guard every stretch of track. Open a station to work its signals and crossovers by hand.
- **Passengers and money.** Crowds go south in the morning and north in the evening. People who wait too long give up, and your goodwill falls.
- **Monsoon.** Heavy rain cuts visibility and floods three low stretches. Send slow trains round on the fast tracks, or buy pumps.
- **Motorman mode.** Drive from the cab and stop at the platform mark. Pass one red signal and you get a warning. Pass a second and you are off duty. Don't stop, and you hit the train ahead.
- **Ride along.** Follow any train, or look out from its side.
- **Three languages.** Menus and station announcements in English, Hindi and Marathi.
- **Save and continue.** The game saves by itself in your browser.

## How it works

```mermaid
flowchart LR
    Line["js/line.js<br/>stations, tracks, curve"] --> Sim["js/sim.js<br/>trains, signals, people, money, rain"]
    Line --> World["js/world.js<br/>3D city, stations, trains"]
    Paint["js/paint.js<br/>textures drawn in code"] --> World
    Sim --> Main["js/main.js<br/>screen, camera, panels, cab"]
    World --> Main
    Text["js/text.js<br/>three languages"] --> Main
    Audio["js/audio.js<br/>sounds and announcements"] --> Main
    Main <--> Save[("Browser storage<br/>saved game")]
```

Before a train passes a signal, the game checks these things:

```mermaid
flowchart TD
    A["Train nears a signal"] --> B{"Next stretch empty?"}
    B -- No --> R["Red: wait"]
    B -- Yes --> C{"Flooded, or held by hand?"}
    C -- Yes --> R
    C -- No --> D{"Crossover free?"}
    D -- No --> R
    D -- Yes --> E["Lock the crossover<br/>for this train"]
    E --> G["Yellow or green: go"]
    R --> A
```

## Before you run it

- A modern browser with 3D graphics (WebGL 2) turned on.
- [Python 3](https://www.python.org/downloads/), only used as a small web server. Opening `index.html` straight from the folder doesn't work, because browsers block its scripts there.
- No account and no installation of packages.

## Start the project

1. Download the project:

   ```bash
   git clone https://github.com/malharshah04/mumbai-local-tycoon.git
   ```

2. Go into its folder:

   ```bash
   cd mumbai-local-tycoon
   ```

3. Start the web server:

   ```bash
   python -m http.server 8000
   ```

4. Open http://localhost:8000.

On Windows you can double-click `start.bat` in place of steps 3 and 4.

## Controls

| Where | Controls |
| --- | --- |
| The line | Drag to turn, scroll or pinch to zoom, `Shift` and drag to move. `←` `→` move along the line, `Space` pauses |
| Line map | Press a station to open it, or a train to follow it |
| The cab | `W` power, `S` brake, `Space` emergency brake, `H` horn, `Esc` leave. Drag to look around. There are buttons for touch screens |

## Database

There is no database and nothing to set up. The saved game and your settings stay in your own browser (`localStorage`), under `mumbai-local-save` and `mumbai-local-settings`. Clearing the browser's site data removes them.

## Keys

The game needs no API keys or passwords.

## Libraries

| Library | Used for | Where |
| --- | --- | --- |
| [Three.js](https://threejs.org/) (MIT) | 3D graphics | `vendor/` |
| [Mukta](https://github.com/EkType/Mukta) (Open Font License) | Latin and Devanagari lettering | `fonts/` |

Both are included, so there is nothing to install. Textures and sounds are made in code.

## Change the game

| To change | Look in |
| --- | --- |
| Stations, tracks and the places that flood | `js/line.js` |
| Prices, train sizes, fares and how many people travel | `js/sim.js` |
| Any text | `js/text.js` |
| The city and stations | `js/world.js` |

Test the rules with Node.js 20 or newer:

```bash
npm test
```

## What comes next

- Borivali to Dahanu Road, then the Central and Harbour lines with their bridges
- Train school, guard, ticket checker, night shift and carshed
- First-person repair missions, accidents at track changes, mega blocks and festivals
- A shared leaderboard and a two-player mode

Station positions, fares and timings are close to real life but simplified for play. Train prices are made up. This is a fan project and is not connected to Indian Railways.

---

Made with love ❤️ by Malhar Shah
