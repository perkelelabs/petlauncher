// Unit test of launcher.js. Run: gjs -m gnome/extension/test/test-launcher.js
import System from 'system';

import {
    APP_ID,
    COLLAPSED_HEIGHT,
    EDGE_MARGIN,
    LAUNCHER_TITLE,
    SETTINGS_APP_ID,
    activateApp,
    launcherPosition,
    isLauncher,
    linePosition,
    positionSetting,
    queryKept,
    queryLine,
    relativePlace,
    rowsAbove,
    settingsHostAppId,
    trayIconVisible,
} from '../petlauncher@repo.pet/launcher.js';

const failures = [];

function test(name, body) {
    try {
        body();
        print(`ok     ${name}`);
    } catch (e) {
        failures.push(name);
        print(`FAILED ${name}: ${e.message}`);
    }
}

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function assertEqual(actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e)
        throw new Error(`expected ${e}, got ${a}`);
}

test('centers the collapsed launcher in the work area of a large monitor', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};
    const workArea = {x: 0, y: 32, width: 3008, height: 1660};

    const position = launcherPosition(size, workArea);

    assert(COLLAPSED_HEIGHT === 64, `COLLAPSED_HEIGHT is ${COLLAPSED_HEIGHT}`);
    assertEqual(position, {x: 1129, y: 830});
});

test('centers the collapsed launcher in a monitor that is right of a different monitor', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};
    const workArea = {x: 3008, y: 234, width: 1920, height: 1200};

    const position = launcherPosition(size, workArea);

    assertEqual(position, {x: 3593, y: 802});
});

test('puts a launcher with rows at the place of the collapsed launcher', () => {
    const workArea = {x: 0, y: 32, width: 3008, height: 1660};
    const collapsed = launcherPosition({width: 750, height: COLLAPSED_HEIGHT}, workArea);

    const tall = launcherPosition({width: 750, height: 520}, workArea);

    assertEqual(tall, collapsed);
});

test('moves a tall launcher up when its bottom is below the work area', () => {
    const size = {width: 750, height: 700};
    const workArea = {x: 0, y: 32, width: 1280, height: 1000};

    const position = launcherPosition(size, workArea);

    assertEqual(position, {x: 265, y: 332});
});

test('rounds a half pixel down', () => {
    const size = {width: 751, height: COLLAPSED_HEIGHT};
    const workArea = {x: 0, y: 0, width: 1920, height: 1201};

    const position = launcherPosition(size, workArea);

    assertEqual(position, {x: 584, y: 568});
});

test('keeps the top left corner in the work area when the window is larger', () => {
    const size = {width: 2000, height: 1300};
    const workArea = {x: 3008, y: 234, width: 1920, height: 1200};

    const position = launcherPosition(size, workArea);

    assertEqual(position, {x: 3008, y: 234});
});

test('accepts the window with the application ID and the launcher title', () => {
    const accepted = isLauncher(APP_ID, LAUNCHER_TITLE);

    assertEqual(accepted, true);
});

test('refuses a different window of petlauncher', () => {
    const settings = isLauncher(APP_ID, 'petlauncher Settings');
    const dictionary = isLauncher(APP_ID, 'Dictionary');

    assertEqual([settings, dictionary], [false, false]);
});

test('refuses a window of a different application with the launcher title', () => {
    const accepted = isLauncher('org.example.Other', LAUNCHER_TITLE);

    assertEqual(accepted, false);
});

test('refuses a window that has no application ID or title yet', () => {
    const noAppId = isLauncher(null, LAUNCHER_TITLE);
    const noTitle = isLauncher(APP_ID, null);

    assertEqual([noAppId, noTitle], [false, false]);
});

test('shows the tray icon only when the action state is true', () => {
    const states = [true, false, null];

    const visible = states.map(state => trayIconVisible(state));

    assertEqual(visible, [true, false, false]);
});

const WORK_AREAS = [
    {x: 0, y: 32, width: 3008, height: 1660},
    {x: 3008, y: 234, width: 1920, height: 1200},
];

test('a query is kept until the time of the state, or with no limit for -1', () => {
    const now = 1795722113580300;
    const states = [now + 1, now, now - 1, -1, 0, null];

    const kept = states.map(state => queryKept(state, now));

    assertEqual(kept, [true, false, false, true, false, false]);
});

test('opens a moved launcher at its place on each monitor', () => {
    const size = {width: 750, height: 300};

    const first = linePosition({x: 100, y: 200}, size, WORK_AREAS);
    const second = linePosition({x: 3100, y: 300}, size, WORK_AREAS);

    assertEqual([first, second], [{x: 100, y: 200}, {x: 3100, y: 300}]);
});

test('forgets a moved place whose query line is not in a work area', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const goneMonitor = linePosition({x: 5000, y: 300}, size, WORK_AREAS);
    const onTwoMonitors = linePosition({x: 2500, y: 300}, size, WORK_AREAS);
    const underTopBar = linePosition({x: 100, y: 10}, size, WORK_AREAS);

    assertEqual([goneMonitor, onTwoMonitors, underTopBar], [null, null, null]);
});

test('moves a moved launcher up when its rows go below the work area', () => {
    const size = {width: 750, height: 500};

    const position = linePosition({x: 100, y: 1500}, size, WORK_AREAS);

    assertEqual(position, {x: 100, y: 1192});
});

test('keeps the query line of a moved launcher with rows above at its place', () => {
    const size = {width: 750, height: 300};

    const fits = linePosition({x: 100, y: 1000}, size, WORK_AREAS, true);
    const nearTop = linePosition({x: 100, y: 100}, size, WORK_AREAS, true);

    assertEqual([fits, nearTop], [{x: 100, y: 764}, {x: 100, y: 32}]);
});

test('puts the query line at one third of the work area for upper-third', () => {
    const size = {width: 750, height: 300};

    const position = launcherPosition(size, WORK_AREAS[0], {mode: 'upper-third'});

    assertEqual(position, {x: 1129, y: 553});
});

test('puts the query line at one quarter of the work area for upper-quarter', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const first = launcherPosition(size, WORK_AREAS[0], {mode: 'upper-quarter'});
    const second = launcherPosition(size, WORK_AREAS[1], {mode: 'upper-quarter'});

    assertEqual([first, second], [{x: 1129, y: 415}, {x: 3593, y: 502}]);
});

test('puts the launcher below the top bar with a margin for top', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const first = launcherPosition(size, WORK_AREAS[0], {mode: 'top'});
    const second = launcherPosition(size, WORK_AREAS[1], {mode: 'top'});

    assert(EDGE_MARGIN === 24, `EDGE_MARGIN is ${EDGE_MARGIN}`);
    assertEqual([first, second], [{x: 1129, y: 56}, {x: 3593, y: 258}]);
});

test('puts the query line at two thirds of the work area for lower-third', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const first = launcherPosition(size, WORK_AREAS[0], {mode: 'lower-third'});
    const second = launcherPosition(size, WORK_AREAS[1], {mode: 'lower-third'});

    assertEqual([first, second], [{x: 1129, y: 1106}, {x: 3593, y: 1002}]);
});

test('puts the query line at three quarters of the work area for lower-quarter', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const first = launcherPosition(size, WORK_AREAS[0], {mode: 'lower-quarter'});
    const second = launcherPosition(size, WORK_AREAS[1], {mode: 'lower-quarter'});

    assertEqual([first, second], [{x: 1129, y: 1245}, {x: 3593, y: 1102}]);
});

test('puts the launcher above the bottom of the work area with a margin for bottom', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};

    const first = launcherPosition(size, WORK_AREAS[0], {mode: 'bottom'});
    const second = launcherPosition(size, WORK_AREAS[1], {mode: 'bottom'});

    assertEqual([first, second], [{x: 1129, y: 1604}, {x: 3593, y: 1346}]);
});

test('puts the rows above the query line only for the positions below the center', () => {
    const modes = ['top', 'upper-quarter', 'upper-third', 'center', 'lower-third',
        'lower-quarter', 'bottom', 'custom'];

    const above = modes.map(mode => rowsAbove({mode, x: 0.5, y: 0.9}));

    assertEqual(above, [false, false, false, false, true, true, true, false]);
});

test('keeps the query line of a launcher with rows above at its place for bottom', () => {
    const collapsed = launcherPosition({width: 750, height: COLLAPSED_HEIGHT}, WORK_AREAS[0],
        {mode: 'bottom'});
    const tall = launcherPosition({width: 750, height: 500}, WORK_AREAS[0], {mode: 'bottom'});

    assertEqual([collapsed, tall], [{x: 1129, y: 1604}, {x: 1129, y: 1168}]);
});

test('keeps a launcher with rows above in the work area when the rows do not fit', () => {
    const size = {width: 750, height: 1000};

    const position = launcherPosition(size, WORK_AREAS[1], {mode: 'lower-third'});

    assertEqual(position, {x: 3593, y: 234});
});

test('gives the query line at the top or at the bottom of a frame', () => {
    const frame = {x: 100, y: 200, width: 750, height: 300};

    const below = queryLine(frame, false);
    const above = queryLine(frame, true);

    assertEqual([below, above], [
        {x: 100, y: 200, width: 750, height: COLLAPSED_HEIGHT},
        {x: 100, y: 436, width: 750, height: COLLAPSED_HEIGHT},
    ]);
});

test('puts a custom place at the same fractions of each work area', () => {
    const size = {width: 750, height: COLLAPSED_HEIGHT};
    const custom = {mode: 'custom', x: 0.25, y: 0.1};

    const first = launcherPosition(size, WORK_AREAS[0], custom);
    const second = launcherPosition(size, WORK_AREAS[1], custom);

    assertEqual([first, second], [{x: 377, y: 198}, {x: 3113, y: 354}]);
});

test('keeps a custom place in the work area', () => {
    const custom = {mode: 'custom', x: 1, y: 0.95};

    const collapsed = launcherPosition({width: 750, height: COLLAPSED_HEIGHT}, WORK_AREAS[0], custom);
    const tall = launcherPosition({width: 750, height: 500}, WORK_AREAS[0], custom);

    assertEqual([collapsed, tall], [{x: 2258, y: 1609}, {x: 2258, y: 1192}]);
});

test('gives the fractions of a frame that open the launcher at the same frame again', () => {
    const frame = {x: 377, y: 198, width: 750, height: 300};

    const place = relativePlace(frame, WORK_AREAS[0]);
    const position = launcherPosition(frame, WORK_AREAS[0], {mode: 'custom', ...place});

    assertEqual(place, {x: 0.25, y: 0.1});
    assertEqual(position, {x: 377, y: 198});
});

test('gives the fractions of the query line of a launcher with rows above', () => {
    const frame = {x: 377, y: 626, width: 750, height: 300};

    const place = relativePlace(queryLine(frame, true), WORK_AREAS[0]);
    const pinned = launcherPosition({width: 750, height: COLLAPSED_HEIGHT}, WORK_AREAS[0],
        {mode: 'custom', ...place});

    assertEqual(place, {x: 0.25, y: 0.5});
    assertEqual(pinned, {x: 377, y: 862});
});

test('reads the position setting from the action state, with center as the default', () => {
    const states = [['top', 0, 0], ['upper-quarter', 0, 0], ['lower-third', 0, 0],
        ['lower-quarter', 0, 0], ['bottom', 0, 0], ['custom', 0.25, 0.1],
        ['sideways', 0, 0], null];

    const settings = states.map(state => positionSetting(state));

    assertEqual(settings, [
        {mode: 'top', x: 0, y: 0},
        {mode: 'upper-quarter', x: 0, y: 0},
        {mode: 'lower-third', x: 0, y: 0},
        {mode: 'lower-quarter', x: 0, y: 0},
        {mode: 'bottom', x: 0, y: 0},
        {mode: 'custom', x: 0.25, y: 0.1},
        {mode: 'center', x: 0, y: 0},
        {mode: 'center', x: 0, y: 0},
    ]);
});

test('activates the first window of a running app without launching a new one', () => {
    const activated = [];
    const launched = [];
    const app = {get_windows: () => ['first-window', 'second-window']};

    const result = activateApp(
        app,
        window => activated.push(window),
        target => {
            launched.push(target);
            return true;
        },
    );

    assertEqual(result, true);
    assertEqual(activated, ['first-window']);
    assertEqual(launched, []);
});

test('launches an app through the shell when it has no open windows', () => {
    const activated = [];
    const launched = [];
    const app = {get_windows: () => []};

    const result = activateApp(
        app,
        window => activated.push(window),
        target => {
            launched.push(target);
            return true;
        },
    );

    assertEqual(result, true);
    assertEqual(activated, []);
    assertEqual(launched.length, 1);
});

test('returns false when the app is unknown or launching fails', () => {
    const emptyApp = {get_windows: () => []};

    const unknown = activateApp(null, () => {}, () => true);
    const launchFalse = activateApp(emptyApp, () => {}, () => false);
    const launchThrows = activateApp(emptyApp, () => {}, () => {
        throw new Error('launch failed');
    });

    assertEqual([unknown, launchFalse, launchThrows], [false, false, false]);
});

test('identifies org.gnome.Settings.desktop as the host app for settings panels', () => {
    const panels = [
        ['gnome-system-panel.desktop', 'gnome-control-center system'],
        ['gnome-about-panel.desktop', 'gnome-control-center system about'],
        ['gnome-sound-panel.desktop', '/usr/bin/gnome-control-center sound'],
        ['gnome-sound-panel.desktop', '"/opt/my tools/gnome-control-center" sound'],
        ['gnome-display-panel.desktop', 'env XDG_CURRENT_DESKTOP=GNOME gnome-control-center display'],
        ['gnome-power-panel.desktop', 'gnome-control-center --verbose power'],
    ].map(([id, cmd]) => settingsHostAppId(id, cmd));

    const nonPanels = [
        [SETTINGS_APP_ID, 'gnome-control-center'],
        [SETTINGS_APP_ID, 'gnome-control-center system'],
        ['custom-settings.desktop', 'gnome-control-center'],
        ['custom-settings.desktop', 'gnome-control-center %U'],
        ['custom-settings.desktop', 'gnome-control-center --overview'],
        ['software-properties-gtk.desktop', 'software-properties-gtk'],
        ['org.mozilla.firefox.desktop', 'firefox %u'],
        ['gnome-system-panel.desktop', null],
        [null, 'gnome-control-center system'],
    ].map(([id, cmd]) => settingsHostAppId(id, cmd));

    assertEqual(panels, [
        SETTINGS_APP_ID,
        SETTINGS_APP_ID,
        SETTINGS_APP_ID,
        SETTINGS_APP_ID,
        SETTINGS_APP_ID,
        SETTINGS_APP_ID,
    ]);
    assertEqual(nonPanels, [null, null, null, null, null, null, null, null, null]);
});

test('raises an already-open host window after launching a settings panel', () => {
    const events = [];
    const panelApp = {get_windows: () => []};
    const settingsApp = {get_windows: () => ['settings-window']};

    const result = activateApp(
        panelApp,
        window => events.push(`activate:${window}`),
        () => {
            events.push('launch:panel');
            return true;
        },
        settingsApp,
    );

    assertEqual(result, true);
    assertEqual(events, ['launch:panel', 'activate:settings-window']);
});

test('still returns true if raising the host window throws after a successful launch', () => {
    const panelApp = {get_windows: () => []};
    const settingsApp = {get_windows: () => ['settings-window']};

    const result = activateApp(
        panelApp,
        () => {
            throw new Error('activate failed');
        },
        () => true,
        settingsApp,
    );

    assertEqual(result, true);
});

test('does not raise a host window when it is closed or when launching the panel fails', () => {
    const activated = [];
    const panelApp = {get_windows: () => []};
    const closedHost = {get_windows: () => []};
    const openHost = {get_windows: () => ['settings-window']};

    const coldStart = activateApp(
        panelApp,
        window => activated.push(window),
        () => true,
        closedHost,
    );
    const failedLaunch = activateApp(
        panelApp,
        window => activated.push(window),
        () => false,
        openHost,
    );

    assertEqual([coldStart, failedLaunch], [true, false]);
    assertEqual(activated, []);
});

if (failures.length > 0) {
    print(`${failures.length} test(s) failed`);
    System.exit(1);
}
print('all tests passed');
