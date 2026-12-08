// The petlauncher icon in the top bar. It shows while the program is on the
// session bus and the state of its action `tray-icon` is true. The icon and
// its menu call the actions of the program through org.gtk.Actions.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Action, trayIconVisible} from './launcher.js';

function setupTrayButton(button, activate) {
    button._activate = activate;
    button.add_child(new St.Icon({
        icon_name: 'system-search-symbolic',
        style_class: 'system-status-icon',
    }));
    button.menu.addAction('Show petlauncher', () => activate(Action.SHOW));
    button.menu.addAction('Settings', () => activate(Action.SETTINGS));
    button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    button.menu.addAction('Quit', () => activate(Action.QUIT));
}

// GNOME Shell 50+ replaced PanelMenu.Button.vfunc_event with
// Clutter.ClickGesture and removed StWidget.vfunc_event. Use Object.hasOwn so
// an inherited Clutter.Actor.prototype.vfunc_event is not mistaken for the
// GNOME 46-49 PanelMenu.Button handler.
const TrayButton = Object.hasOwn(PanelMenu.Button.prototype, 'vfunc_event')
    ? GObject.registerClass(
        class TrayButton extends PanelMenu.Button {
            _init(activate) {
                super._init(0.5, 'petlauncher');
                setupTrayButton(this, activate);
            }

            // The primary button shows the launcher. The other buttons and a
            // touch open the menu.
            vfunc_event(event) {
                if (event.type() === Clutter.EventType.BUTTON_PRESS &&
                    event.get_button() === Clutter.BUTTON_PRIMARY) {
                    this.menu.close();
                    this._activate(Action.SHOW);
                    return Clutter.EVENT_STOP;
                }
                return super.vfunc_event(event);
            }
        })
    : GObject.registerClass(
        class TrayButton extends PanelMenu.Button {
            _init(activate) {
                super._init(0.5, 'petlauncher');
                setupTrayButton(this, activate);
                if (this._clickGesture) {
                    this.remove_action(this._clickGesture);
                    this._clickGesture = new Clutter.ClickGesture();
                    this._clickGesture.set_recognize_on_press(true);
                    this._clickGesture.connect('recognize', gesture => {
                        const event = gesture.get_point_event(0);
                        if (event?.type() === Clutter.EventType.BUTTON_PRESS &&
                            gesture.get_button() === Clutter.BUTTON_PRIMARY) {
                            this.menu.close();
                            this._activate(Action.SHOW);
                        } else {
                            this.menu.toggle();
                        }
                    });
                    this.add_action(this._clickGesture);
                }
            }
        });

export class Tray {
    /**
     * @param {string} role - the role in the status area of the top bar
     * @param {ProgramActions} actions - the actions of the program
     */
    constructor(role, actions) {
        this._actions = actions;
        this._button = new TrayButton(name => actions.activate(name));
        this._button.visible = false;
        Main.panel.addToStatusArea(role, this._button);
    }

    destroy() {
        this._button.destroy();
        this._button = null;
    }

    update() {
        this._button.visible = trayIconVisible(this._actions.state(Action.TRAY_ICON));
    }
}
