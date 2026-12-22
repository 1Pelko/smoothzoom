# Smooth Zoom

<p align="center"><img src="icons/smoothzoom.png" width="128" alt="Smooth Zoom"></p>

[Polski](README.pl.md)

A screen magnifier for GNOME Shell. A movable lens follows your cursor and shows the area around it magnified, smoothly and on any monitor.

## Features

- **Lens that follows the cursor**, with adjustable follow smoothness.
- **Multi-monitor support.** The lens can be dragged anywhere across the combined area of all monitors.
- **Zoom levels** from 1.5× to 6×, changed on the fly.
- **Lens sizes:** small (320 × 240), medium (480 × 360), large (640 × 480) and extra large (800 × 600).
- **Frame style:** none, subtle or strong.
- **Always on top.** When switched off, the lens hides while the active window covers it and returns when the window moves away.
- **Starting position:** a corner of the screen or the center.
- **Right-click menu** on the lens for all of the above.
- Works over fullscreen windows, for example a browser in fullscreen mode.

## Default hotkeys

| Hotkey      | Action                                      |
| ----------- | ------------------------------------------- |
| `<Super>+Z` | Toggle the magnifier.                       |
| `<Super>+X` | Pause or resume cursor following.           |

## Right-click menu

| Item                  | Options                                              |
| --------------------- | ---------------------------------------------------- |
| Zoom                  | 1.5×, 2×, 2.5×, 3×, 4×, 5×, 6×                       |
| Rozmiar (Size)        | Small, medium, large, extra large                    |
| Śledzenie kursora     | Cursor following on or off                           |
| Płynność śledzenia    | Very smooth, smooth, fast                            |
| Ramka lupy            | None, subtle, strong                                 |
| Położenie początkowe  | Top left, top right, bottom left, bottom right, center |
| Zawsze na wierzchu    | On or off                                            |

The menu is currently in Polish.

## Preferences

Zoom level, lens size, follow smoothness, starting position, frame style and "Always on top" chosen in the right-click menu are saved between sessions.

The preferences window (GNOME Extensions app) also lets you change the default zoom level, the animation duration, the cursor smoothing, whether following starts automatically on zoom-in, and both hotkeys. It is currently in English.

## Installation

Download the latest `.zip` from the [Releases](https://github.com/1Pelko/smoothzoom/releases) page and install it:

```bash
gnome-extensions install --force smoothzoom@1pelko.github.io.zip
gnome-extensions enable smoothzoom@1pelko.github.io
```

Or build and install from source:

```bash
make pack
gnome-extensions install --force smoothzoom@1pelko.github.io.zip
gnome-extensions enable smoothzoom@1pelko.github.io
```

On Wayland, log out and log in again after installing or updating so that GNOME Shell loads the new code.

## Launcher (optional)

To add a "Smooth Zoom" entry with the icon to the application menu, so the magnifier can be toggled with a click or pinned to the dock, run this from the project folder:

```bash
./launcher/install-launcher.sh
```

The launcher only works while the extension is enabled. If the icon does not change right away, log out and log in again.

## Compatibility

Developed and tested on GNOME Shell 50 (Ubuntu 26.04 LTS). The metadata lists GNOME Shell 45 to 50, but versions other than 50 have not been tested.

## Known limitations

- The context menu is in Polish only.

## AI assistance

Large parts of the changes made to the original project (lens menu, fullscreen fix, always-on-top behaviour, remembered settings) were written with the help of Claude, an AI assistant by Anthropic, and tested by hand by the author. The code has not been reviewed by the GNOME extensions team and is not published on extensions.gnome.org. It is distributed through GitHub only.

## Credits and license

This project is based on [Smooth Zoom](https://github.com/kevinchappell/smoothzoom) by Kevin Chappell and has been substantially changed. Released under the MIT License, see [LICENSE](LICENSE).
