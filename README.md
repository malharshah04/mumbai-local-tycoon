# Mumbai Local Tycoon

Run Mumbai's local trains in 3D. Set the timetable, buy trains, work the signals and get through the monsoon on four lines. Then step inside and do the jobs yourself: drive, guard, check tickets, repair the track, and wash the trains at night.

**Play online: https://malharshah04.github.io/mumbai-local-tycoon/**

![Trains in the city, with the game's name board](assets/title.jpg)

| Run the line | Drive a train |
| --- | --- |
| ![A local passes through the city, with the timetable open](assets/line.jpg) | ![The view from the cab, with a yellow signal ahead](assets/drive.jpg) |

| Cross the creek to Vashi | Check tickets | Work the night shift |
| --- | --- | --- |
| ![The Harbour line bridge over the creek](assets/creek.jpg) | ![Inside a coach, with passengers in their seats](assets/ticket.jpg) | ![Palghar station at 1:30 at night, lit by a torch](assets/night.jpg) |

## The four lines

| Line | From and to | Stations |
| --- | --- | --- |
| Western | Churchgate to Dahanu Road, with the creek bridges at Vasai | 37 |
| Central | CSMT to Kalyan | 26 |
| Harbour | CSMT to Panvel, over the creek at Vashi | 25 |
| Goregaon–Panvel | Goregaon to Panvel, over the flyover between Khar Road and Bandra | 27 |

## Features

### Run the railway

- **Timetable.** Slow or fast trains, where they turn back, how often they run, and ladies coaches and ladies specials.
- **Trains.** 12-car, 15-car, AC and older locals, each with its own price, room and running cost. Express trains share the track between Churchgate and Dahanu Road.
- **Signals and track changes.** Red, yellow and green signals guard every stretch of track. Open a station to work its signals and track changes by hand. Move them under a train and it derails.
- **Passengers and stations.** Crowds move with the rush hours and lose patience when they wait. Add footbridges, wider and longer platforms, and food stalls.
- **Monsoon.** Heavy rain cuts visibility and floods the low stretches. Send trains round on the fast tracks, or buy pumps.
- **Trouble.** Broken signals, wires and trains, people and cattle on the track, and passengers who fall ill. Send a crew, or go and fix it yourself.
- **Special days.** Match day, Ganpati, New Year's Eve, winter fog and the Sunday mega block.
- **Career.** Five ranks and twelve badges.

### Do the jobs

| Job | What you do |
| --- | --- |
| Motorman | Drive from the cab and stop at the platform mark. Pass one red signal and you get a warning. Keep going and you hit the train ahead |
| Guard | Open the doors on the right side, let people board, and ring the bell |
| Ticket checker | Ask for tickets in the coach and spot the wrong ones |
| Dabbawala | Load the lunches before the doors close |
| Lost bag | Find a bag from its description |
| Engineer | Repair signals, track changes, wires and broken trains, and put a derailed train back on the track |
| Night shift | Work on the track between the last train and the first |
| Carshed | Wash and repair a train |

After an accident, the **inquiry** plays it back and lists what went wrong.

### More ways to play

- **Train school.** Eight lessons, from starting a train to a final test in the rain.
- **Challenges.** Clear Dadar by 10, the July flood, after the match, everything at once, and a full week.
- **Two players.** One person runs the control room and the other drives. Share a five-letter code to join.
- **Leaderboard.** Everyone's best days, highest score first.
- **Ride along and photo mode.** Look out from any train, and save a picture.
- **Three languages.** Menus and station announcements in English, Hindi and Marathi.
- **Save and continue.** The game saves by itself in your browser.

## How it works

```mermaid
flowchart LR
    Line["line.js<br/>stations, tracks, bridges"] --> Sim["sim.js<br/>trains, signals, people, rain"]
    Sim --> Game["game.js<br/>four lines, money, career"]
    School["school.js<br/>lessons, challenges"] --> Main
    Game --> Main["main.js<br/>screen, panels, cab, guard"]
    Line --> World["world.js and paint.js<br/>3D city, stations, trains"]
    World --> Main
    Foot["foot.js and rooms.js<br/>jobs on foot, coach, carshed"] --> Main
    Text["text.js and audio.js<br/>languages and sound"] --> Main
    Main <--> Save[("Browser storage<br/>saved game")]
    Main <--> Online["scores.js and net.js<br/>leaderboard, second player"]
    Online <--> Server["server/index.js<br/>on Cloudflare"] <--> Board[("Leaderboard<br/>SQLite")]
```

Before a train passes a signal, the game checks these things:

```mermaid
flowchart TD
    A["Train nears a signal"] --> B{"Next stretch empty?"}
    B -- No --> R["Red: wait"]
    B -- Yes --> C{"Flooded, broken,<br/>or held by hand?"}
    C -- Yes --> R
    C -- No --> D{"Track change free?"}
    D -- No --> R
    D -- Yes --> E["Lock the track change<br/>for this train"]
    E --> G["Yellow or green: go"]
    R --> A
```

In a two-player game, the control room runs the railway and sends its state to the driver every second:

```mermaid
sequenceDiagram
    participant C as Control room
    participant P as Game server
    participant D as Driver
    C->>P: Open a room
    P-->>C: Room is open under the code
    D->>P: Join with the code
    P-->>C: The driver is here
    C->>P: Trains, signals and rain, every second
    P->>D: The same, passed on
    D->>P: Power, brake, horn and messages
    P->>C: The same, passed on
```

## Before you run it

- A modern browser with 3D graphics (WebGL 2) turned on.
- [Python 3](https://www.python.org/downloads/), only used as a small web server. Opening `index.html` straight from the folder doesn't work, because browsers block its scripts there.
- No account and no packages to install, so there is no `requirements.txt`. Only the online server below needs Node.js.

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

## Online server

The shared leaderboard and the two-player rooms run on [Cloudflare Workers](https://developers.cloudflare.com/workers/), in the `server` folder. The game already uses the one online, so you only need this part to run your own. If `SERVER` in `js/config.js` is empty, scores stay in your browser and two players meet through [PeerJS](https://peerjs.com/).

It is made for Cloudflare's free plan, which allows 100,000 requests a day. Past a free limit the server stops answering until the next day. It does not charge.

To try it on your computer you need [Node.js](https://nodejs.org/) 22 or newer:

```bash
cd server
npm install
npm run dev
```

Then set `SERVER` in `js/config.js` to `http://localhost:8787`.

To put it online, with a free Cloudflare account:

1. In Cloudflare, open **Workers & Pages**, choose **Create application**, then connect this GitHub repository.
2. Set the root directory to `server` and the deploy command to `npx wrangler deploy`. Leave the build command empty.
3. Deploy, then put the address you get, which ends in `workers.dev`, in `js/config.js`.
4. If the game is on your own website, add its address to `SITES` at the top of `server/index.js`.

## Controls

| Where | Controls |
| --- | --- |
| The line | Drag to turn, scroll or pinch to zoom, `Shift` and drag to move. `←` `→` move along the line, `Space` pauses |
| Line map | Press a station to open it, or a train to follow it |
| The cab | `W` power, `S` brake, `Space` emergency brake, `H` horn, `Esc` leave. Drag to look around |
| On foot | `W` `A` `S` `D` walk, `Shift` run, `E` work (hold it when asked). Drag to look around. `Esc` leaves the job |
| The guard | Use the buttons for the doors and the bell |

Phones and tablets get buttons and a stick in place of the keys.

## Database

The leaderboard is one small SQLite table inside the online server. Cloudflare creates it on the first start, so there is nothing to set up.

| Column | Meaning |
| --- | --- |
| `name` | The name the player typed |
| `score` | Their best day |
| `days` | Days played |
| `carried` | People carried in all |
| `date` | When the score was added |

Each name keeps its highest score, and the best 500 are kept. The server refuses impossible numbers, but it can't tell if a score was really played, so treat the leaderboard as a friendly one.

The saved game and settings stay in your own browser (`localStorage`), under names that start with `mumbai-local-`. Clearing the browser's site data removes them.

## Keys

There are no API keys or passwords in this project. Cloudflare signs in to GitHub itself when you connect the repository.

## Libraries

| Library | Used for | Where |
| --- | --- | --- |
| [Three.js](https://threejs.org/) (MIT) | 3D graphics | `vendor/` |
| [PeerJS](https://peerjs.com/) (MIT) | Connecting two players when there is no online server | `vendor/` |
| [Mukta](https://github.com/EkType/Mukta) (Open Font License) | Latin and Devanagari lettering | `fonts/` |

All are included, so there is nothing to install. The online server uses [Wrangler](https://developers.cloudflare.com/workers/wrangler/), Cloudflare's own tool. Textures and sounds are made in code.

## Change the game

| To change | Look in |
| --- | --- |
| Stations, tracks and the places that flood | `js/line.js` |
| Prices, train sizes, fares and how many people travel | `js/sim.js` |
| Ranks, badges and special days | `js/game.js` |
| Lessons and challenges | `js/school.js` |
| Repairs and other jobs on foot | `js/foot.js`, `js/rooms.js` |
| The address of the online server | `js/config.js` |
| The leaderboard and rooms | `server/index.js` |
| Any text | `js/text.js` |
| The city and stations | `js/world.js` |

Test the rules with Node.js 20 or newer:

```bash
npm test
```

## What is simplified

- Station positions are close to the real map. Fares, timings and train prices are made up or rounded for play.
- The Western line has four tracks all the way to Dahanu Road.
- The Goregaon–Panvel line leaves out Vadala Road.

This is a fan project and is not connected to Indian Railways.

---

Made with love ❤️ by Malhar Shah
