import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { Zoomer } from './zoomer.js';
import Gio from 'gi://Gio';

const DBUS_IFACE = `<node>
  <interface name="org.gnome.Shell.Extensions.SmoothZoom">
    <method name="ToggleZoom"/>
  </interface>
</node>`;

export default class SmoothZoomExtension extends Extension {
    enable() {
        this._zoomer = new Zoomer(this.getSettings());
        this._zoomer.enable();

        this._dbusImpl = Gio.DBusExportedObject.wrapJSObject(
            DBUS_IFACE,
            {
                ToggleZoom: () => {
                    this._zoomer?.toggleZoom();
                },
            }
        );

        this._dbusOwnerId = Gio.bus_own_name(
            Gio.BusType.SESSION,
            'org.gnome.Shell.Extensions.SmoothZoom',
            Gio.BusNameOwnerFlags.NONE,
            (connection, _name) => {
                this._dbusImpl.export(
                    connection,
                    '/org/gnome/Shell/Extensions/SmoothZoom'
                );
            },
            null,
            null
        );
    }

    disable() {
        if (this._dbusOwnerId) {
            Gio.bus_unown_name(this._dbusOwnerId);
            this._dbusOwnerId = 0;
        }

        this._dbusImpl?.unexport();
        this._dbusImpl = null;

        this._zoomer?.disable();
        this._zoomer = null;
    }
}
