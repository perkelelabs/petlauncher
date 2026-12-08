// The GNOME part of petlauncher: it puts the launcher window on the monitor
// with the pointer each time the window shows, at the place of the setting
// window_position, with the query line at the same place for each window
// height. Below the center the rows go up from the query line, and the
// extension keeps the query line at its place when the window grows (ADR
// 0010). A launcher that the owner moved opens again at that place while the
// query is kept, and the program can pin that place (ADR 0009). It also adds
// the petlauncher icon to the top bar. docs/gnome-extension.md gives the
// contract with the program and the test results.
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {
    Action,
    isLauncher,
    launcherPosition,
    linePosition,
    positionSetting,
    queryKept,
    queryLine,
    relativePlace,
    rowsAbove,
} from './launcher.js';
import {AppActivator} from './apps.js';
import {ProgramActions} from './program.js';
import {Tray} from './tray.js';

export default class PetlauncherExtension extends Extension {
    enable() {
        this._line = null;
        this._above = false;
        this._moved = null;
        this._shown = null;
        this._actions = new ProgramActions(() => this._tray?.update());
        this._tray = new Tray(this.uuid, this._actions);
        this._appActivator = new AppActivator();
        this._mapId = global.window_manager.connect('map',
            (_wm, actor) => this._onMap(actor.meta_window));
        this._grabEndId = global.display.connect('grab-op-end',
            (_display, window) => this._onGrabEnd(window));
    }

    disable() {
        this._unfollow();
        global.window_manager.disconnect(this._mapId);
        global.display.disconnect(this._grabEndId);
        this._mapId = this._grabEndId = 0;
        this._appActivator.destroy();
        this._appActivator = null;
        this._tray.destroy();
        this._tray = null;
        this._actions.destroy();
        this._actions = null;
    }

    // GNOME emits `map` after the first buffer of the window and before it
    // paints the window. Mutter does a move that keeps the size at once, so
    // the first painted frame is already at its place.
    _onMap(window) {
        if (!isLauncher(window.get_wm_class(), window.get_title()))
            return;
        const frame = window.get_frame_rect();
        const position = positionSetting(this._actions.state(Action.WINDOW_POSITION));
        this._above = rowsAbove(position);
        const kept = queryKept(this._actions.state(Action.KEPT_QUERY_UNTIL), GLib.get_real_time());
        const moved = kept && this._moved
            ? linePosition(this._moved, frame, workAreas(window), this._above) : null;
        if (moved === null)
            this._moved = null;
        const monitor = global.display.get_current_monitor();
        const placed = moved ??
            launcherPosition(frame, window.get_work_area_for_monitor(monitor), position);
        window.move_frame(false, placed.x, placed.y);
        this._line = queryLine(
            {x: placed.x, y: placed.y, width: frame.width, height: frame.height}, this._above);
        this._follow(window);
        Main.activateWindow(window);
    }

    // ADR 0010: with the rows above, the query line keeps its place when the
    // rows change the height of the window. Mutter keeps the top of a window
    // that changes its size, so the extension moves the window. GNOME emits
    // `size-changed` before it paints the window with the new size.
    _onSizeChanged(window) {
        if (!this._above)
            return;
        const frame = window.get_frame_rect();
        const placed = linePosition(this._line, frame, workAreas(window), true);
        if (placed !== null && (placed.x !== frame.x || placed.y !== frame.y))
            window.move_frame(false, placed.x, placed.y);
    }

    _follow(window) {
        this._unfollow();
        this._shown = window;
        window.connectObject(
            'size-changed', () => this._onSizeChanged(window),
            'unmanaged', () => this._unfollow(),
            this);
    }

    _unfollow() {
        this._shown?.disconnectObject(this);
        this._shown = null;
    }

    // The launcher cannot change its size with the mouse, so the end of a
    // grab at a different place is a move by the owner. The extension and
    // the program get the place of the query line, so that the query line
    // stays there when the rows change, and the pin button keeps it.
    _onGrabEnd(window) {
        if (!window || !isLauncher(window.get_wm_class(), window.get_title()))
            return;
        const line = queryLine(window.get_frame_rect(), this._above);
        if (line.x === this._line?.x && line.y === this._line?.y)
            return;
        this._line = line;
        this._moved = {x: line.x, y: line.y};
        const place = relativePlace(line, window.get_work_area_current_monitor());
        this._actions.activate(Action.LAUNCHER_MOVED, new GLib.Variant('(dd)', [place.x, place.y]));
    }
}

function workAreas(window) {
    const count = global.display.get_n_monitors();
    return Array.from({length: count}, (_, monitor) => window.get_work_area_for_monitor(monitor));
}
