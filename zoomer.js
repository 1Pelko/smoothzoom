// Parts of this file were written with AI assistance (Claude) and tested by the author.
// Not reviewed by, nor submitted to, extensions.gnome.org.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';

const FOLLOW_TICK_MS = 16;       // ~60Hz

// Prototype: fixed-size magnifier viewport.
const LENS_MARGIN = 30;

function monitorIndexForPoint(x, y) {
    const monitors = Main.layoutManager.monitors;
    for (let i = 0; i < monitors.length; i++) {
        const m = monitors[i];
        if (x >= m.x && x < m.x + m.width &&
            y >= m.y && y < m.y + m.height)
            return i;
    }
    return Main.layoutManager.primaryIndex;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class Zoomer {
    constructor(settings) {
        this._settings = settings;
        this._state = 'IDLE';   // IDLE | ZOOMING_IN | ZOOMED | ZOOMING_OUT
        this._container = null;
        this._zoomActor = null;
        this._clone = null;
        this._mon = null;       // {x,y,w,h} of active monitor
        this._pivotX = 0;
        this._pivotY = 0;
        this._followEnabled = settings.get_boolean('follow-default-on');
        this._zoomScale = settings.get_double('zoom-level');

        // Current magnifier dimensions.
        // Persisted in GSettings so the user's last choice survives restart.
        this._lensWidth = settings.get_int('lens-width');
        this._lensHeight = settings.get_int('lens-height');

        this._followTimer = 0;
        this._boundKeys = [];

        // Drag state for the magnifier window.
        this._dragging = false;
        this._dragOffsetX = 0;
        this._dragOffsetY = 0;
        this._dragPressId = 0;
        this._dragMotionId = 0;
        this._dragReleaseId = 0;

        // Context menu manager.
        this._contextMenuManager = null;

        // Visual frame around the magnifier.
        this._frame = null;
        this._frameStyle = ['none', 'subtle', 'strong'].includes(settings.get_string('frame-style'))
            ? settings.get_string('frame-style')
            : 'strong';


    }

    enable() {
        const modes = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP;
        const add = (key, handler) => {
            Main.wm.addKeybinding(
                key, this._settings,
                Meta.KeyBindingFlags.NONE, modes,
                handler);
            this._boundKeys.push(key);
        };
        add('hotkey-zoom', () => this.toggleZoom());
        add('hotkey-follow', () => this.toggleFollow());

        // Rebind hotkeys live when the user changes them in prefs.
        const rebind = (key, handler) => {
            Main.wm.removeKeybinding(key);
            Main.wm.addKeybinding(
                key, this._settings,
                Meta.KeyBindingFlags.NONE, modes,
                handler);
        };
        this._settings.connectObject(
            'changed::hotkey-zoom',
            () => rebind('hotkey-zoom', () => this.toggleZoom()),
            'changed::hotkey-follow',
            () => rebind('hotkey-follow', () => this.toggleFollow()),
            'changed::follow-default-on', () => {
                // Only updates the default; doesn't flip an in-progress zoom.
                if (this._state === 'IDLE')
                    this._followEnabled = this._settings.get_boolean('follow-default-on');
            },
            this);
    }

    disable() {
        this._settings.disconnectObject(this);
        for (const key of this._boundKeys)
            Main.wm.removeKeybinding(key);
        this._boundKeys = [];
        this._teardown();
    }

    _setOnTop(active) {
        if (active === !!this._unredirectDisabled)
            return;
        if (active)
            global.compositor.disable_unredirect();
        else
            global.compositor.enable_unredirect();
        this._unredirectDisabled = active;
    }

    _checkOcclusion() {
        if (!this._container || this._contextMenu?.isOpen)
            return;
        let covered = false;
        const win = global.display.focus_window;
        // window_type 1 = pulpit
        if (this._alwaysOnTop === false && win && !win.minimized &&
            win.window_type !== 1) {
            const r = win.get_frame_rect();
            const x = this._container.x;
            const y = this._container.y;
            covered = r.x < x + this._lensWidth && r.x + r.width > x &&
                r.y < y + this._lensHeight && r.y + r.height > y;
        }
        this._container.visible = !covered;
        this._setOnTop(!covered);
    }

    _stopOcclusionWatch() {
        if (this._occlusionTimer)
            clearInterval(this._occlusionTimer);
        this._occlusionTimer = null;
    }

    _teardown() {
        this._stopOcclusionWatch();
        this._setOnTop(false);
        this._stopFollow();
        this._stopDragging();

        if (this._contextMenu) {
            this._contextMenu.close();
            this._contextMenu.destroy();
            this._contextMenu = null;
        }
        this._frame = null;

        if (this._zoomActor)
            this._zoomActor.remove_all_transitions();
        if (this._container)
            this._container.destroy();
        this._container = null;
        this._zoomActor = null;
        this._clone = null;
        this._mon = null;
        this._state = 'IDLE';
        this._settings = null;
    }

    toggleZoom() {
        if (this._state === 'IDLE' || this._state === 'ZOOMING_OUT')
            this._zoomIn();
        else
            this._zoomOut();
    }

    toggleFollow() {
        if (this._state === 'IDLE') return;
        this._followEnabled = !this._followEnabled;
        if (this._followEnabled && this._state === 'ZOOMED')
            this._startFollow();
        else
            this._stopFollow();
    }

    _zoomIn() {
        const [px, py] = global.get_pointer();
        const monIdx = monitorIndexForPoint(px, py);
        const mon = Main.layoutManager.monitors[monIdx];
        if (!mon)
            return;

        if (this._container) {
            this._stopFollow();
            if (this._zoomActor)
                this._zoomActor.remove_all_transitions();
            this._container.destroy();
            this._container = null;
            this._zoomActor = null;
            this._clone = null;
        }

        const zoomScale = this._zoomScale;
        const zoomDuration = this._settings.get_int('zoom-duration-ms');
        this._followEnabled = this._settings.get_boolean('follow-default-on');

        this._mon = {x: mon.x, y: mon.y, w: mon.width, h: mon.height};

        // Initial viewport position on the active monitor.
        const initialPosition = this._settings.get_string('initial-position');
        let lensX;
        let lensY;

        switch (initialPosition) {
        case 'top-left':
            lensX = mon.x + LENS_MARGIN;
            lensY = mon.y + LENS_MARGIN;
            break;
        case 'bottom-left':
            lensX = mon.x + LENS_MARGIN;
            lensY = mon.y + mon.height - this._lensHeight - LENS_MARGIN;
            break;
        case 'bottom-right':
            lensX = mon.x + mon.width - this._lensWidth - LENS_MARGIN;
            lensY = mon.y + mon.height - this._lensHeight - LENS_MARGIN;
            break;
        case 'center':
            lensX = mon.x + (mon.width - this._lensWidth) / 2;
            lensY = mon.y + (mon.height - this._lensHeight) / 2;
            break;
        case 'top-right':
        default:
            lensX = mon.x + mon.width - this._lensWidth - LENS_MARGIN;
            lensY = mon.y + LENS_MARGIN;
            break;
        }

        this._container = new Clutter.Actor({
            x: lensX,
            y: lensY,
            width: this._lensWidth,
            height: this._lensHeight,
            clip_to_allocation: true,
            reactive: true,
        });

        // Left mouse button on the lens starts dragging it.
        this._dragPressId = this._container.connect(
            'button-press-event',
            (_actor, event) => {
                const button = event.get_button();
                if (button === Clutter.BUTTON_SECONDARY) {
                    this._showContextMenu();
                    return Clutter.EVENT_STOP;
                }

                if (button !== Clutter.BUTTON_PRIMARY)
                    return Clutter.EVENT_PROPAGATE;

                const [mx, my] = event.get_coords();
                this._dragging = true;
                this._dragOffsetX = mx - this._container.x;
                this._dragOffsetY = my - this._container.y;

                this._startDragging();

                return Clutter.EVENT_STOP;
            }
        );

        // The zoom actor is positioned so that the point under
        // the mouse appears at the center of the lens.
        this._zoomActor = new Clutter.Actor({
            x: 0,
            y: 0,
            width: mon.width,
            height: mon.height,
            reactive: false,
        });
        this._container.add_child(this._zoomActor);

        // Visual frame: above the magnified image, never captures mouse input.
        this._frame = new St.Widget({
            x: 0,
            y: 0,
            width: this._lensWidth,
            height: this._lensHeight,
            reactive: false,
            style: `
                background-color: transparent;
                border: 3px solid rgba(255, 255, 255, 0.92);
                border-radius: 16px;
            `,
        });
        this._container.add_child(this._frame);

        this._clone = new Clutter.Clone({
            source: Main.uiGroup,
            x: -mon.x,
            y: -mon.y,
            clip_to_allocation: true,
            reactive: false,
        });
        this._zoomActor.add_child(this._clone);

        global.stage.add_child(this._container);
        this.setFrameStyle(this._frameStyle);
        this._alwaysOnTop = this._settings.get_boolean('always-on-top');
        this._setOnTop(true);
        this._stopOcclusionWatch();
        this._occlusionTimer = setInterval(() => this._checkOcclusion(), 200);

        // Manage the magnifier's context menu and outside-click grab.
        this._contextMenuManager = new PopupMenu.PopupMenuManager(
            this._container
        );

        const centerX = this._lensWidth / 2;
        const centerY = this._lensHeight / 2;
        const sourceX = px - mon.x;
        const sourceY = py - mon.y;

        // Scale around the origin and translate the scaled scene so
        // the cursor's source position lands in the lens center.
        const targetX = centerX - sourceX * zoomScale;
        const targetY = centerY - sourceY * zoomScale;

        this._zoomActor.set_scale(1.0, 1.0);
        this._zoomActor.set_position(0, 0);

        this._state = 'ZOOMING_IN';

        this._zoomActor.ease({
            scale_x: zoomScale,
            scale_y: zoomScale,
            x: targetX,
            y: targetY,
            duration: zoomDuration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (this._state === 'ZOOMING_IN') {
                    this._state = 'ZOOMED';
                    if (this._followEnabled)
                        this._startFollow();
                }
            },
        });
    }

    _showContextMenu() {
        if (!this._container)
            return;

        // Close and remove an existing menu before opening a new one.
        if (this._contextMenu) {
            this._contextMenu.close();
            this._contextMenu.destroy();
            this._contextMenu = null;
        }

        this._contextMenu = new PopupMenu.PopupMenu(
            this._container,
            0.5,
            St.Side.TOP
        );

        // Register the menu with its manager so outside clicks are handled.
        this._contextMenuManager.addMenu(this._contextMenu);

        this._contextMenu.addMenuItem(
            new PopupMenu.PopupMenuItem('Smooth Zoom')
        );

        this._contextMenu.addMenuItem(
            new PopupMenu.PopupSeparatorMenuItem()
        );

        const zoomMenu = new PopupMenu.PopupSubMenuMenuItem('Zoom');

        const zoomLevels = [1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0];
        const zoomItems = [];

        const updateZoomMenu = () => {
            for (const entry of zoomItems) {
                const active = Math.abs(this._zoomScale - entry.level) < 0.01;
                entry.item.label.text = active
                    ? `${entry.level}× ✓`
                    : `${entry.level}×`;
            }
        };

        for (const level of zoomLevels) {
            const item = new PopupMenu.PopupMenuItem(`${level}×`);

            item.connect('activate', () => {
                this.setZoomScale(level);
                updateZoomMenu();
            });

            zoomItems.push({level, item});
            zoomMenu.menu.addMenuItem(item);
        }

        updateZoomMenu();
        this._contextMenu.addMenuItem(zoomMenu);

        const sizeMenu = new PopupMenu.PopupSubMenuMenuItem('Rozmiar');

        const sizeProfiles = [
            {name: 'Mała', width: 320, height: 240},
            {name: 'Średnia', width: 480, height: 360},
            {name: 'Duża', width: 640, height: 480},
            {name: 'Bardzo duża', width: 800, height: 600},
        ];

        const sizeItems = [];

        const updateSizeMenu = () => {
            for (const entry of sizeItems) {
                const active =
                    this._lensWidth === entry.width &&
                    this._lensHeight === entry.height;

                entry.item.label.text = active
                    ? `${entry.name} (${entry.width} × ${entry.height}) ✓`
                    : `${entry.name} (${entry.width} × ${entry.height})`;
            }
        };

        for (const profile of sizeProfiles) {
            const item = new PopupMenu.PopupMenuItem(
                `${profile.name} (${profile.width} × ${profile.height})`
            );

            item.connect('activate', () => {
                this.setLensSize(profile.width, profile.height);
                updateSizeMenu();
            });

            sizeItems.push({
                name: profile.name,
                width: profile.width,
                height: profile.height,
                item,
            });

            sizeMenu.menu.addMenuItem(item);
        }

        updateSizeMenu();
        this._contextMenu.addMenuItem(sizeMenu);

        const followItem = new PopupMenu.PopupMenuItem(
            this._followEnabled
                ? 'Śledzenie kursora ✓'
                : 'Śledzenie kursora'
        );

        followItem.connect('activate', () => {
            this.toggleFollow();

            followItem.label.text = this._followEnabled
                ? 'Śledzenie kursora ✓'
                : 'Śledzenie kursora';
        });

        this._contextMenu.addMenuItem(followItem);

        const smoothingMenu = new PopupMenu.PopupSubMenuMenuItem(
            'Płynność śledzenia'
        );

        const smoothingProfiles = [
            {name: 'Bardzo płynna', value: 0.10},
            {name: 'Płynna', value: 0.18},
            {name: 'Szybka', value: 0.35},
        ];

        const smoothingItems = [];

        const updateSmoothingMenu = () => {
            const current = this._settings.get_double('follow-smoothing');

            for (const entry of smoothingItems) {
                const active = Math.abs(current - entry.value) < 0.001;

                entry.item.label.text = active
                    ? `${entry.name} ✓`
                    : entry.name;
            }
        };

        for (const profile of smoothingProfiles) {
            const item = new PopupMenu.PopupMenuItem(profile.name);

            item.connect('activate', () => {
                this._settings.set_double(
                    'follow-smoothing',
                    profile.value
                );
                updateSmoothingMenu();
            });

            smoothingItems.push({
                name: profile.name,
                value: profile.value,
                item,
            });

            smoothingMenu.menu.addMenuItem(item);
        }

        updateSmoothingMenu();
        this._contextMenu.addMenuItem(smoothingMenu);

        const frameMenu = new PopupMenu.PopupSubMenuMenuItem('Ramka lupy');

        const frameProfiles = [
            {name: 'Brak', value: 'none'},
            {name: 'Delikatna', value: 'subtle'},
            {name: 'Wyraźna', value: 'strong'},
        ];

        const updateFrameMenu = () => {
            for (const entry of frameProfiles) {
                entry.item.label.text =
                    entry.name + (this._frameStyle === entry.value ? ' ✓' : '');
            }
        };

        for (const profile of frameProfiles) {
            const item = new PopupMenu.PopupMenuItem(profile.name);
            item.connect('activate', () => {
                this.setFrameStyle(profile.value);
                updateFrameMenu();
            });
            profile.item = item;
            frameMenu.menu.addMenuItem(item);
        }

        updateFrameMenu();
        this._contextMenu.addMenuItem(frameMenu);

        const positionMenu = new PopupMenu.PopupSubMenuMenuItem('Położenie początkowe');

        const positionProfiles = [
            {name: 'Lewy górny', value: 'top-left'},
            {name: 'Prawy górny', value: 'top-right'},
            {name: 'Lewy dolny', value: 'bottom-left'},
            {name: 'Prawy dolny', value: 'bottom-right'},
            {name: 'Środek', value: 'center'},
        ];

        const updatePositionMenu = () => {
            const current = this._settings.get_string('initial-position');

            for (const entry of positionProfiles) {
                entry.item.label.text =
                    entry.name + (current === entry.value ? ' ✓' : '');
            }
        };

        for (const profile of positionProfiles) {
            const item = new PopupMenu.PopupMenuItem(profile.name);

            item.connect('activate', () => {
                this._settings.set_string('initial-position', profile.value);
                updatePositionMenu();
            });

            profile.item = item;
            positionMenu.menu.addMenuItem(item);
        }

        updatePositionMenu();
        this._contextMenu.addMenuItem(positionMenu);


        const onTopItem = new PopupMenu.PopupMenuItem('Zawsze na wierzchu');
        const updateOnTopItem = () => {
            onTopItem.label.text = 'Zawsze na wierzchu' +
                (this._alwaysOnTop !== false ? ' ✓' : '');
        };
        onTopItem.connect('activate', () => {
            this._alwaysOnTop = this._alwaysOnTop === false;
            this._settings.set_boolean('always-on-top', this._alwaysOnTop);
            this._checkOcclusion();
            updateOnTopItem();
        });
        updateOnTopItem();
        this._contextMenu.addMenuItem(onTopItem);

        Main.uiGroup.add_child(this._contextMenu.actor);

        this._contextMenu.open();
    }

    _startDragging() {
        if (this._dragMotionId || this._dragReleaseId)
            return;

        this._dragMotionId = global.stage.connect(
            'motion-event',
            (_actor, event) => {
                if (!this._dragging || !this._container)
                    return Clutter.EVENT_PROPAGATE;

                // If the button has already been released but Clutter
                // did not deliver button-release-event, terminate the
                // drag on the next motion event.
                const state = event.get_state();
                if (!(state & Clutter.ModifierType.BUTTON1_MASK)) {
                    this._stopDragging();
                    return Clutter.EVENT_PROPAGATE;
                }

                const [mx, my] = event.get_coords();

                let x = mx - this._dragOffsetX;
                let y = my - this._dragOffsetY;

                // Keep the lens inside the combined bounds of all monitors.
                const monitors = Main.layoutManager.monitors;
                if (monitors.length > 0) {
                    const minX = Math.min(...monitors.map(m => m.x));
                    const minY = Math.min(...monitors.map(m => m.y));
                    const maxX = Math.max(...monitors.map(m => m.x + m.width)) -
                        this._container.width;
                    const maxY = Math.max(...monitors.map(m => m.y + m.height)) -
                        this._container.height;

                    x = Math.max(minX, Math.min(x, maxX));
                    y = Math.max(minY, Math.min(y, maxY));
                }

                this._container.set_position(x, y);
                return Clutter.EVENT_STOP;
            }
        );

        this._dragReleaseId = global.stage.connect(
            'button-release-event',
            (_actor, event) => {
                if (!this._dragging)
                    return Clutter.EVENT_PROPAGATE;

                if (event.get_button() === Clutter.BUTTON_PRIMARY) {
                    this._stopDragging();
                    return Clutter.EVENT_STOP;
                }

                return Clutter.EVENT_PROPAGATE;
            }
        );
    }

    _stopDragging() {
        this._dragging = false;

        if (this._dragMotionId) {
            global.stage.disconnect(this._dragMotionId);
            this._dragMotionId = 0;
        }

        if (this._dragReleaseId) {
            global.stage.disconnect(this._dragReleaseId);
            this._dragReleaseId = 0;
        }

        // Keep the button-press handler connected.
        // It must remain available for the next drag operation.
    }

    _zoomOut() {
        this._stopOcclusionWatch();
        this._setOnTop(false);
        if (!this._container || !this._zoomActor) return;
        this._stopFollow();
        this._state = 'ZOOMING_OUT';
        const container = this._container;
        const zoomActor = this._zoomActor;
        const zoomDuration = this._settings.get_int('zoom-duration-ms');
        zoomActor.remove_all_transitions();
        zoomActor.ease({
            scale_x: 1.0,
            scale_y: 1.0,
            duration: zoomDuration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (this._container === container) {
                    container.destroy();
                    this._container = null;
                    this._zoomActor = null;
                    this._clone = null;
                    this._mon = null;
                    this._state = 'IDLE';
                }
            },
        });
    }

    _startFollow() {
        if (this._followTimer) return;
        this._followTimer = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            FOLLOW_TICK_MS,
            () => {
                this._followTick();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _stopFollow() {
        if (this._followTimer) {
            GLib.source_remove(this._followTimer);
            this._followTimer = 0;
        }
    }

    setFrameStyle(style) {
        if (!this._frame)
            return;

        if (!["none", "subtle", "strong"].includes(style))
            return;

        this._frameStyle = style;
        this._settings.set_string('frame-style', style);

        const borderWidth = style === "none" ? 0 : style === "subtle" ? 2 : 3;
        this._frame.set_style(`background-color: transparent; border: ${borderWidth}px solid rgba(255, 255, 255, 0.92); border-radius: 16px;`);
    }

    setLensSize(width, height) {
        if (!this._container || !this._zoomActor || !this._mon)
            return;

        const newWidth = Number(width);
        const newHeight = Number(height);

        if (!Number.isFinite(newWidth) || !Number.isFinite(newHeight) ||
            newWidth <= 0 || newHeight <= 0)
            return;

        // Preserve the visual center of the magnifier on screen.
        const oldCenterX = this._container.x + this._lensWidth / 2;
        const oldCenterY = this._container.y + this._lensHeight / 2;

        this._lensWidth = newWidth;
        this._lensHeight = newHeight;

        this._settings.set_int('lens-width', newWidth);
        this._settings.set_int('lens-height', newHeight);

        this._container.set_size(newWidth, newHeight);

        if (this._frame)
            this._frame.set_size(newWidth, newHeight);

        const newX = oldCenterX - newWidth / 2;
        const newY = oldCenterY - newHeight / 2;

        // Keep the resized lens inside the combined monitor bounds.
        const monitors = Main.layoutManager.monitors;
        let boundedX = newX;
        let boundedY = newY;

        if (monitors.length > 0) {
            const minX = Math.min(...monitors.map(m => m.x));
            const minY = Math.min(...monitors.map(m => m.y));
            const maxX = Math.max(...monitors.map(m => m.x + m.width)) - newWidth;
            const maxY = Math.max(...monitors.map(m => m.y + m.height)) - newHeight;

            boundedX = Math.max(minX, Math.min(boundedX, maxX));
            boundedY = Math.max(minY, Math.min(boundedY, maxY));
        }

        this._container.set_position(boundedX, boundedY);

        // Recalculate the zoom transform around the current pointer.
        const [px, py] = global.get_pointer();
        const centerX = newWidth / 2;
        const centerY = newHeight / 2;
        const sourceX = px - this._mon.x;
        const sourceY = py - this._mon.y;

        const targetX = centerX - sourceX * this._zoomScale;
        const targetY = centerY - sourceY * this._zoomScale;

        this._zoomActor.set_position(targetX, targetY);
    }

    setZoomScale(scale) {
        if (!this._zoomActor || !this._mon)
            return;

        const newScale = Number(scale);

        if (!Number.isFinite(newScale) || newScale <= 0)
            return;

        this._zoomScale = newScale;
        this._settings.set_double('zoom-level', newScale);

        const [px, py] = global.get_pointer();
        const centerX = this._lensWidth / 2;
        const centerY = this._lensHeight / 2;
        const sourceX = px - this._mon.x;
        const sourceY = py - this._mon.y;

        const targetX = centerX - sourceX * newScale;
        const targetY = centerY - sourceY * newScale;

        this._zoomActor.set_scale(newScale, newScale);
        this._zoomActor.set_position(targetX, targetY);
    }

    _followTick() {
        if (!this._zoomActor || !this._mon)
            return;

        const smoothing = this._settings.get_double('follow-smoothing');
        const zoomScale = this._zoomScale;
        const [px, py] = global.get_pointer();

        const centerX = this._lensWidth / 2;
        const centerY = this._lensHeight / 2;
        const sourceX = px - this._mon.x;
        const sourceY = py - this._mon.y;

        const targetX = centerX - sourceX * zoomScale;
        const targetY = centerY - sourceY * zoomScale;

        const currentX = this._zoomActor.x;
        const currentY = this._zoomActor.y;

        this._zoomActor.set_position(
            currentX + (targetX - currentX) * smoothing,
            currentY + (targetY - currentY) * smoothing
        );
    }
}
