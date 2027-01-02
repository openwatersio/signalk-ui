package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.BoatUser
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.permissionOf
import io.openwaters.signalk.core.permissionTitle
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.People
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.addUser
import io.openwaters.signalk.server.people
import io.openwaters.signalk.server.removeUser
import io.openwaters.signalk.server.saveUser
import java.io.IOException

/** What a page about users or devices has to show, once the boat has answered. */
internal sealed interface Answer<out T> {
    data class Known<T>(val value: T) : Answer<T>
    data class Failed(val why: String) : Answer<Nothing>
    /** Nobody signs in to the boat. */
    data object SecurityDisabled : Answer<Nothing>
    /** Until the restart, the server has no users to show or change. */
    data object TurningOff : Answer<Nothing>
}

/**
 * Shows a page once it has read what it is about. Until then, and while security isn't on, it says so instead.
 *
 * @param what the list it reads, in the words for when that fails.
 * @param frame the page around those words.
 * @param read is asked again when the boat is back. Whoever may no longer change anything is taken back.
 */
@Composable
internal fun <T> SecurityOn(
    session: Session, what: String, onBack: () -> Unit, onOpen: (Screen) -> Unit, frame: @Composable (@Composable (Modifier) -> Unit) -> Unit,
    read: suspend (People) -> T, content: @Composable (T) -> Unit,
) {
    val state by session.state.collectAsStateWithLifecycle()
    val isOpen = state.access?.isOpen == true
    AdminsOnly(session, onBack)
    var answer by remember(session) { mutableStateOf<Answer<T>?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    LaunchedEffect(session, state.url, isConnecting, isOpen, tries) {
        if (isConnecting || isOpen) return@LaunchedEffect
        answer = try {
            val people = session.people()
            if (people.isTurningOff) Answer.TurningOff else Answer.Known(read(people))
        } catch (error: IOException) {
            // What someone is reading or changing stays when the connection drops.
            answer as? Answer.Known ?: Answer.Failed(error.words)
        }
    }
    val shown = if (isOpen) Answer.SecurityDisabled else answer
    if (shown is Answer.Known) content(shown.value)
    else frame { modifier -> Unready(shown, what, onRetry = { answer = null; tries++ }, onEnable = { onOpen(Screen.Web("/settings/security")) }, modifier) }
}

/** Takes whoever may no longer change the boat's settings back from the page it is on. */
@Composable
internal fun AdminsOnly(session: Session, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val isAdmin = state.access?.isAdmin
    var wasAdmin by remember(session) { mutableStateOf(false) }
    LaunchedEffect(isAdmin) {
        // The app can also open here, before the boat has answered.
        if (isAdmin == false || isAdmin == null && wasAdmin) onBack()
        wasAdmin = isAdmin == true
    }
}

@Composable
internal fun Unready(answer: Answer<*>?, what: String, onRetry: () -> Unit, onEnable: () -> Unit, modifier: Modifier = Modifier) = when (answer) {
    is Answer.Failed -> Message("Couldn’t load $what", answer.why, modifier) { TextButton(onRetry) { Text("Try again") } }
    Answer.TurningOff -> Message("Security will be disabled when Signal K restarts", null, modifier)
    Answer.SecurityDisabled -> Message("Security is disabled", "Anyone on the boat’s network can change anything. Enable security to have people sign in.", modifier) {
        Button(onEnable) { Text("Enable security") }
    }
    is Answer.Known, null -> Loading(modifier)
}

/** Who can sign in to the boat. */
@Composable
fun UsersPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    SecurityOn(session, "the users", onBack, onOpen, frame = { inner -> Page({ Text("Users") }, onBack) { inner(Modifier.padding(it)) } }, read = { it.users }) {
        UsersList(it, state.access?.name, onBack, onOpen)
    }
}

@Composable
internal fun UsersList(users: List<BoatUser>, me: String?, onBack: () -> Unit, onOpen: (Screen) -> Unit) = ListPage("Users", onBack) {
    group(users + null) { user, index ->
        if (user == null) Row("Add user", index, users.size + 1, { onOpen(Screen.NewUser) }, R.drawable.ic_add)
        else Row(user.title(me), index, users.size + 1, { onOpen(Screen.User(user.id)) }, line = { Text(permissionTitle(user.type)) })
    }
}

/** Someone new, with a password that an admin chooses for them. */
@Composable
fun NewUserPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) =
    SecurityOn(session, "the users", onBack, onOpen, frame = { ClosablePage("Add user", onBack, content = it) }, read = {}) {
        NewUserForm(onBack, session::addUser)
    }

@Composable
internal fun NewUserForm(onBack: () -> Unit, onAdd: suspend (name: String, password: String, permission: Permission) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    // Android takes what rememberTextFieldState keeps out of the app when it puts the app away, to bring the page back with.
    val password = remember { TextFieldState() }
    var permission by rememberSaveable { mutableStateOf(Permission.READ_ONLY) }
    var nameProblem by rememberSaveable { mutableStateOf<String?>(null) }
    // What was wrong with a password goes with the password.
    var passwordProblem by remember { mutableStateOf<String?>(null) }
    FormPage(
        "Add user", "Add user", "Couldn’t add them.", isChanged = name.isNotEmpty() || password.text.isNotEmpty() || permission != Permission.READ_ONLY, onBack,
        // The server takes the spaces off both ends, so the name it would keep is the one to check.
        onSend = { onAdd(name.trim(), password.text.toString(), permission) },
        isValid = {
            nameProblem = BoatUser.problemWithName(name.trim())
            passwordProblem = BoatUser.problemWithPassword(password.text.toString())
            nameProblem == null && passwordProblem == null
        },
    ) {
        WordsField(
            "Username", name, { name = it; nameProblem = null }, nameProblem,
            KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next), ContentType.NewUsername,
        )
        SecretField("Password", password, passwordProblem) { passwordProblem = null }
        PermissionField(permission) { permission = it }
    }
}

/** @param keep why it can't be changed. */
@Composable
internal fun PermissionField(permission: Permission, keep: String? = null, onChoose: (Permission) -> Unit) =
    ChoiceField("Permission", permission, Permission.entries, { it.title }, hint = keep ?: permission.line, enabled = keep == null, onChoose = onChoose)

/** One person's permission and password. */
@Composable
fun UserPage(session: Session, id: String, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    SecurityOn(session, "the users", onBack, onOpen, frame = { ClosablePage(id, onBack, content = it) }, read = { it.users }) { users ->
        UserForm(
            id, users, state.access?.name, onBack,
            onSave = { permission, password -> session.saveUser(id, permission, password) }, onRemove = { session.removeUser(id) },
        )
    }
}

@Composable
internal fun UserForm(
    id: String, users: List<BoatUser>, me: String?, onBack: () -> Unit, onSave: suspend (Permission?, password: String?) -> Unit, onRemove: suspend () -> Unit,
) {
    val user = users.find { it.id == id } ?: return ClosablePage(id, onBack) { Message("There’s no such user", "They may have been removed.", it) }
    val keep = user.whyKeep(users, me)
    // As it was when the form opened, and kept with the field: against a later read, an untouched field would pass for a change.
    val before = rememberSaveable { permissionOf(user.type) ?: Permission.READ_ONLY }
    // A change of permission isn't kept either: it would come back without the password typed with it, and be saved alone.
    var permission by remember { mutableStateOf(before) }
    // Android takes what rememberTextFieldState keeps out of the app when it puts the app away, to bring the page back with.
    val password = remember { TextFieldState() }
    FormPage(
        id, "Save", "Couldn’t save.", isChanged = permission != before || password.text.isNotEmpty(), onBack,
        onSend = { onSave(permission.takeIf { it != before }, password.text.toString().ifEmpty { null }) },
        removal = Removal("Remove user", "Remove $id?", "They won’t be able to sign in again.", "Couldn’t remove them.", canRemove = keep == null, onRemove),
    ) {
        PermissionField(permission, keep) { permission = it }
        SecretField("New password", password)
    }
}
