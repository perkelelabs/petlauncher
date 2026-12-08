// The contract between the extension and the petlauncher program, as plain
// values and functions with no GNOME Shell import, so that gjs can test them.
// docs/gnome-extension.md describes the contract.

export const APP_ID = 'pet.repo.Petlauncher';
export const OBJECT_PATH = '/pet/repo/Petlauncher';
export const LAUNCHER_TITLE = 'petlauncher';

// ADR 0011: the D-Bus object that the extension exports on org.gnome.Shell
// so the program can focus a running application or launch it through GNOME
// Shell.
export const EXTENSION_PATH = '/pet/repo/Petlauncher/Extension';
export const EXTENSION_INTERFACE = 'pet.repo.Petlauncher.Extension';
export const SETTINGS_APP_ID = 'org.gnome.Settings.desktop';

export const Action = Object.freeze({
    SHOW: 'show',
    SETTINGS: 'settings',
    QUIT: 'quit',
    TRAY_ICON: 'tray-icon',
    KEPT_QUERY_UNTIL: 'kept-query-until',
    WINDOW_POSITION: 'window-position',
    LAUNCHER_MOVED: 'launcher-moved',
});

/**
 * @param {string|null} appId - the Wayland application ID of the window
 * @param {string|null} title - the window title
 * @returns {boolean} true for the launcher window of petlauncher
 */
export function isLauncher(appId, title) {
    return appId === APP_ID && title === LAUNCHER_TITLE;
}

/**
 * The height of the launcher frame with no rows, in logical pixels. The
 * program makes the launcher this high when it has no rows.
 */
export const COLLAPSED_HEIGHT = 64;

/**
 * The space between the edge of the work area and the collapsed launcher
 * for the positions `top` and `bottom`, in logical pixels.
 */
export const EDGE_MARGIN = 24;

// The center of the query line as the fraction numerator / denominator of
// the height of the work area. Integers keep the result exact.
const LINE_FRACTIONS = {
    'upper-quarter': [1, 4],
    'upper-third': [1, 3],
    'center': [1, 2],
    'lower-third': [2, 3],
    'lower-quarter': [3, 4],
};

const MODES = ['top', ...Object.keys(LINE_FRACTIONS), 'bottom', 'custom'];

// ADR 0010: the positions below the center, where the rows go up from the
// query line. `WindowPosition::rows_above` in the program has the same
// positions: change the two together.
const ROWS_ABOVE = ['lower-third', 'lower-quarter', 'bottom'];

/**
 * @param {{mode: string}} position - the setting, see `positionSetting`
 * @returns {boolean} true when the rows of the launcher go up from the
 *   query line, false when they go down from it
 */
export function rowsAbove(position) {
    return ROWS_ABOVE.includes(position.mode);
}

/**
 * The query line of a launcher frame: at the top of the frame when the rows
 * go down, at the bottom when they go up.
 *
 * @param {{x: number, y: number, width: number, height: number}} frame -
 *   the frame of the window
 * @param {boolean} above - see `rowsAbove`
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function queryLine(frame, above) {
    const y = above ? frame.y + frame.height - COLLAPSED_HEIGHT : frame.y;
    return {x: frame.x, y, width: frame.width, height: COLLAPSED_HEIGHT};
}

/**
 * The setting `window_position` from the state of the action
 * `window-position` (ADR 0009).
 *
 * @param {Array|null} state - the unpacked state `(sdd)`: the name of the
 *   position and the place of `custom`, or null when the program does not
 *   have the action
 * @returns {{mode: string, x: number, y: number}}
 */
export function positionSetting(state) {
    const [mode, x, y] = state ?? [];
    return MODES.includes(mode) ? {mode, x, y} : {mode: 'center', x: 0, y: 0};
}

// The top of the query line below the top of the work area.
function queryLineTop(position, height) {
    switch (position.mode) {
    case 'top':
        return Math.min(EDGE_MARGIN, Math.max(0, height - COLLAPSED_HEIGHT));
    case 'bottom':
        return Math.max(0, height - COLLAPSED_HEIGHT - EDGE_MARGIN);
    case 'custom':
        return Math.round(position.y * height);
    default: {
        const [numerator, denominator] = LINE_FRACTIONS[position.mode] ?? LINE_FRACTIONS.center;
        return Math.max(0, Math.floor(height * numerator / denominator - COLLAPSED_HEIGHT / 2));
    }
    }
}

// The top of a frame with its query line at `lineTop`. The frame stays in
// the work area: it moves up when it goes below the work area and down when
// it goes above it. A frame larger than the work area has its top there.
function frameTop(lineTop, height, workArea, above) {
    const top = above ? lineTop + COLLAPSED_HEIGHT - height : lineTop;
    const lowestTop = workArea.y + Math.max(0, workArea.height - height);
    return Math.max(workArea.y, Math.min(top, lowestTop));
}

/**
 * The top left corner of the launcher frame for the setting
 * `window_position`. The query line has the same place for each height of
 * the window (ADR 0007): the place of a launcher with the collapsed height.
 * The rows go down from the query line, or up from it below the center
 * (ADR 0010). The launcher is at the horizontal center of the work area, or
 * at the place of `custom`. A launcher that does not fit at that place
 * moves into the work area.
 *
 * @param {{width: number, height: number}} size - the frame size of the window
 * @param {{x: number, y: number, width: number, height: number}} workArea -
 *   the monitor without the top bar
 * @param {{mode: string, x: number, y: number}} position - the setting, see
 *   `positionSetting`
 * @returns {{x: number, y: number}}
 */
export function launcherPosition(size, workArea, position = {mode: 'center', x: 0, y: 0}) {
    const center = position.mode === 'custom'
        ? Math.round(position.x * workArea.width) : workArea.width / 2;
    const left = Math.floor(center - size.width / 2);
    const rightmost = Math.max(0, workArea.width - size.width);
    const lineTop = workArea.y + queryLineTop(position, workArea.height);
    return {
        x: workArea.x + Math.min(Math.max(0, left), rightmost),
        y: frameTop(lineTop, size.height, workArea, rowsAbove(position)),
    };
}

/**
 * The place of a query line as the fractions of `custom`: the horizontal
 * center of the window and the top of its query line in the work area.
 *
 * @param {{x: number, y: number, width: number}} frame - the query line of
 *   the window, see `queryLine`
 * @param {{x: number, y: number, width: number, height: number}} workArea -
 *   the work area of the monitor of the window
 * @returns {{x: number, y: number}}
 */
export function relativePlace(frame, workArea) {
    return {
        x: (frame.x + frame.width / 2 - workArea.x) / workArea.width,
        y: (frame.y - workArea.y) / workArea.height,
    };
}

/**
 * ADR 0009: the state of the action `kept-query-until` tells until when a
 * show of the launcher has the kept query of R9.
 *
 * @param {number|null} state - the wall-clock time in microseconds since
 *   1970, 0 for no kept query, -1 for no time limit, or null when the
 *   program does not have the action
 * @param {number} now - the wall-clock time in microseconds, for example
 *   `GLib.get_real_time()`
 * @returns {boolean} true when the launcher that maps now has the kept query
 */
export function queryKept(state, now) {
    return state === -1 || (typeof state === 'number' && state > now);
}

function contains(area, rect) {
    return rect.x >= area.x && rect.y >= area.y &&
        rect.x + rect.width <= area.x + area.width &&
        rect.y + rect.height <= area.y + area.height;
}

/**
 * The top left corner of the launcher frame with its query line at a given
 * place: the place where the owner moved it, or the place of the query line
 * when the window changes its height with the rows above. A launcher that
 * does not fit moves into the work area, as in `launcherPosition`.
 *
 * @param {{x: number, y: number}} line - the top left corner of the query line
 * @param {{width: number, height: number}} size - the frame size of the window
 * @param {Array<{x: number, y: number, width: number, height: number}>}
 *   workAreas - the monitors without the top bar
 * @param {boolean} above - see `rowsAbove`
 * @returns {{x: number, y: number}|null} null when the query line at that
 *   place is not fully in one work area, for example after a monitor change
 */
export function linePosition(line, size, workAreas, above = false) {
    const rect = {x: line.x, y: line.y, width: size.width, height: COLLAPSED_HEIGHT};
    const workArea = workAreas.find(area => contains(area, rect));
    if (workArea === undefined)
        return null;
    return {x: line.x, y: frameTop(line.y, size.height, workArea, above)};
}

/**
 * @param {boolean|null} state - the state of the action `tray-icon`, or null
 *   when the program does not have the action
 * @returns {boolean}
 */
export function trayIconVisible(state) {
    return state === true;
}

function splitArgs(commandline) {
    const args = [];
    let current = '';
    let quote = null;
    let inArg = false;
    for (let i = 0; i < commandline.length; i++) {
        const ch = commandline[i];
        if (quote) {
            if (ch === '\\' && quote === '"' && i + 1 < commandline.length) {
                current += commandline[++i];
            } else if (ch === quote) {
                quote = null;
            } else {
                current += ch;
            }
            inArg = true;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            inArg = true;
        } else if (ch === '\\' && i + 1 < commandline.length) {
            current += commandline[++i];
            inArg = true;
        } else if (/\s/.test(ch)) {
            if (inArg) {
                args.push(current);
                current = '';
                inArg = false;
            }
        } else {
            current += ch;
            inArg = true;
        }
    }
    if (inArg)
        args.push(current);
    return args;
}

/**
 * Returns the desktop ID of the host application that owns the window of a
 * GNOME Settings panel entry, or null for other entries. Settings panel
 * entries (`Exec=gnome-control-center <panel>`) have no windows under their
 * own desktop ID; their window belongs to `org.gnome.Settings.desktop`.
 *
 * @param {string|null|undefined} desktopId - the desktop file ID
 * @param {string|null|undefined} commandline - `AppInfo.get_commandline()`
 * @returns {string|null}
 */
export function settingsHostAppId(desktopId, commandline) {
    if (!desktopId || desktopId === SETTINGS_APP_ID || !commandline)
        return null;
    const tokens = splitArgs(commandline);
    let index = 0;
    if (tokens[index] === 'env' || tokens[index]?.endsWith('/env')) {
        index++;
        while (index < tokens.length && tokens[index].includes('='))
            index++;
    }
    const program = tokens[index];
    if (!program)
        return null;
    const base = program.slice(program.lastIndexOf('/') + 1);
    if (base !== 'gnome-control-center')
        return null;
    const hasPanel = tokens
        .slice(index + 1)
        .some(arg => arg.length > 0 && !arg.startsWith('-') && !arg.startsWith('%'));
    return hasPanel ? SETTINGS_APP_ID : null;
}

/**
 * ADR 0011: activates a running window of `app`, or launches `app` through
 * GNOME Shell when it has no window. When `hostApp` is given (for example
 * `org.gnome.Settings.desktop` for a GNOME Settings panel entry) and already
 * has an open window, focuses that window after launching `app` so the
 * existing window raises on Wayland. Returns true when handled, false when
 * the caller should fall back to launching the `.desktop` file itself.
 *
 * @param {{get_windows: Function}|null} app - the Shell.App from AppSystem
 * @param {Function} activateWindow - focuses a MetaWindow (`Main.activateWindow`)
 * @param {Function} launchApp - launches an app with no window
 * @param {{get_windows: Function}|null} [hostApp=null] - host app whose
 *   existing window displays `app`, when different from `app`
 * @returns {boolean}
 */
export function activateApp(app, activateWindow, launchApp, hostApp = null) {
    if (!app)
        return false;
    const windows = app.get_windows();
    if (windows.length > 0) {
        activateWindow(windows[0]);
        return true;
    }
    let launched;
    try {
        launched = Boolean(launchApp(app));
    } catch {
        return false;
    }
    if (!launched)
        return false;
    try {
        const hostWindows = hostApp?.get_windows() ?? [];
        if (hostWindows.length > 0)
            activateWindow(hostWindows[0]);
    } catch {
        // The panel already launched; do not trigger a duplicate GIO fallback.
    }
    return true;
}
