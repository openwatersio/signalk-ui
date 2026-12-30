package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import io.openwaters.signalk.Footer
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.AccessDevice
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.permissionOf
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.accessDevices
import io.openwaters.signalk.server.removeDevice
import io.openwaters.signalk.server.saveDevice

/** The displays, apps and other servers that an admin let in when they asked for access. */
@Composable
fun AccessDevicesPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) = SecurityOn(
    session, "the devices", onBack, onOpen, frame = { inner -> Page({ Text("Devices") }, onBack) { inner(Modifier.padding(it)) } }, read = { session.accessDevices() },
) { AccessDevicesList(it, onBack, onOpen) }

@Composable
internal fun AccessDevicesList(devices: List<AccessDevice>, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    if (devices.isEmpty()) return Page({ Text("Devices") }, onBack) {
        Message("No devices yet", "A display or app that requests access shows up in Notifications. Once it’s approved, it’s listed here.", Modifier.padding(it))
    }
    ListPage("Devices", onBack) {
        group(devices) { device, index -> Row(device.name, index, devices.size, { onOpen(Screen.AccessDevice(device.id)) }, line = { Text(device.line()) }) }
    }
}

/** What one device is called and may do. */
@Composable
fun AccessDevicePage(session: Session, id: String, onBack: () -> Unit, onOpen: (Screen) -> Unit) = SecurityOn(
    session, "the devices", onBack, onOpen, frame = { ClosablePage("Device", onBack, content = it) }, read = { session.accessDevices() },
) { devices ->
    AccessDeviceForm(id, devices, onBack, onSave = { permission, name -> session.saveDevice(id, permission, name) }, onRemove = { session.removeDevice(id) })
}

@Composable
internal fun AccessDeviceForm(
    id: String, devices: List<AccessDevice>, onBack: () -> Unit, onSave: suspend (Permission?, name: String?) -> Unit, onRemove: suspend () -> Unit,
) {
    val device = devices.find { it.id == id } ?: return ClosablePage("Device", onBack) { Message("There’s no such device", "It may have been removed.", it) }
    // As they were when the form opened, and kept with the fields: against a later read, an untouched field would pass for a change.
    val before = rememberSaveable { permissionOf(device.permissions) ?: Permission.READ_ONLY }
    val nameBefore = rememberSaveable { device.description.orEmpty() }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var permission by rememberSaveable { mutableStateOf(before) }
    FormPage(
        device.name, "Save", "Couldn’t save.", isChanged = name != nameBefore || permission != before, onBack,
        onSend = { onSave(permission.takeIf { it != before }, name.takeIf { it != nameBefore }) },
        removal = Removal(
            "Remove device", "Remove ${device.name}?", "It loses access right away. To connect again, it has to request access.", "Couldn’t remove it.", remove = onRemove,
        ),
    ) {
        WordsField("Name", name, { name = it })
        PermissionField(permission) { permission = it }
        Footer("${device.accessUntil()} · ${device.id}")
    }
}
