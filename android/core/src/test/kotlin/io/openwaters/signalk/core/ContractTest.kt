package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.io.File
import java.time.Instant
import java.time.ZoneOffset
import kotlin.math.abs

/** Runs every case in android/contract, which holds the web's cases at the commit this app matches. */
@RunWith(Parameterized::class)
class ContractTest(@Suppress("unused") private val name: String, private val check: (JsonElement) -> Unit, private val case: JsonElement) {
    @Test fun matchesTheWeb() = check(case)

    companion object {
        private fun timeOf(text: JsonElement?) = Instant.parse(text.string!!).toEpochMilli()

        private val checks: Map<String, Map<String, (JsonElement) -> Unit>> = mapOf(
            "units" to mapOf(
                "convert" to { c ->
                    val converted = Units.convert(c["value"].number!!, c["formula"].string!!)
                    val expected = c["expected"].number
                    if (expected == null) assertNull(converted)
                    else assertTrue("$converted", abs(converted!! - expected) <= (c["within"].number ?: 0.0))
                },
                "format" to { c ->
                    val display = c["displayUnits"]?.let(DisplayUnits::from)
                    assertEquals(c["expected"].string, Units.format(c["value"].number!!, display, c["units"].string))
                },
                "duration" to { c ->
                    assertEquals(c["expected"].string, Units.duration(c["seconds"].number!!, c["style"].string!!))
                },
            ),
            "look" to mapOf(
                "lookFor" to { c ->
                    val look = Look.of(conditions(c["conditions"]), c["devicePrefersDark"].bool!!)
                    assertEquals(c["expected"].string, look.name.lowercase())
                },
                "readConditions" to { c ->
                    val end = c["deltas"].array.fold(conditions(c["start"])) { now, delta -> now.apply(Delta.from(delta)) }
                    assertEquals(conditions(c["expected"]), end)
                },
            ),
            "connections" to mapOf(
                "titles" to { c ->
                    assertEquals(c["expected"].string, BoatConnection.from(obj("id" to JsonPrimitive("a"), "type" to c["type"], "options" to obj("type" to c["kind"])))!!.kind)
                },
                "health" to { c ->
                    val house = c["statuses"]?.let { Housekeeping().hear(obj("type" to "PROVIDERSTATUS", "data" to it)) } ?: Housekeeping()
                    val health = house.healthOf(BoatConnection.from(c["connection"]!!)!!, c["rate"].number)
                    assertEquals(c["expected"], obj("text" to health.text, "isProblem" to JsonPrimitive(health.isProblem)))
                },
                "devices" to { c ->
                    val names = Sources(c["tree"], c["aliases"].fields.mapValues { it.value.string!! })
                    val values = JsonObject(c["sources"].array.associate { it.string!! to obj("value" to JsonPrimitive(1)) })
                    val heard = BoatData.from(obj("a" to obj("b" to obj("value" to JsonPrimitive(1), "values" to values)))).sourcesOn(c["connection"].string!!)
                    assertEquals(c["expected"], JsonArray(heard.map { obj("source" to it, "title" to names.titleOf(it), "line" to JsonPrimitive(names.lineOf(it))) }))
                },
                "details" to { c ->
                    val details = Sources(c["tree"]).detailsOf(c["source"].string!!)
                    assertEquals(c["expected"], JsonArray(details.map { (title, value) -> JsonArray(listOf(JsonPrimitive(title), JsonPrimitive(value))) }))
                },
                "data" to { c ->
                    val found = BoatData.from(c["boat"]!!).reportedBy(c["source"].string!!)
                    assertEquals(c["expected"], JsonArray(found.map { obj("path" to it.path, "value" to it.value, "source" to it.source) }))
                },
            ),
            "data" to mapOf(
                "flatten" to { c ->
                    val items = BoatData.flatten(c["tree"]!!)
                    assertEquals(c["expected"].array.map { it["path"].string }, items.map { it.path })
                    items.zip(c["expected"].array).forEach { (item, expected) -> assertMatches(expected, json(item)) }
                },
                "applyDelta" to { c ->
                    val data = c["steps"].array.fold(BoatData.from(c["tree"]!!)) { data, step ->
                        data.apply(
                            Delta.from(step["delta"]!!), step["now"].number!!.toLong(), step["newestWins"].bool == true,
                            step["meta"].fields.mapValues { Meta(it.value as JsonObject) },
                        )
                    }
                    c["expected"].fields.forEach { (path, expected) ->
                        assertMatches(expected, data.items[path]?.let(::json) ?: JsonNull, path)
                    }
                },
                "names" to { c ->
                    val item = Item(c["path"].string!!, Reading(JsonNull), meta = Meta(c as JsonObject))
                    assertEquals(c["itemName"].string, item.name)
                    assertEquals(c["leafName"].string, item.leafName)
                    assertEquals(c["levelName"].string, BoatData.levelName(item.path))
                },
                "values" to { c ->
                    assertEquals(c["expected"].string, BoatData.text(c["value"]!!, (c["meta"] as? JsonObject)?.let(::Meta)))
                },
                "sides" to { c ->
                    assertEquals(c["expected"].string, BoatData.text(c["value"]!!, (c["meta"] as? JsonObject)?.let(::Meta), c["path"].string!!))
                },
                "matches" to { c ->
                    val item = BoatData.from(c["tree"]!!).items.getValue(c["path"].string!!)
                    assertEquals(c["expected"].bool, item.matches(c["query"].string!!))
                },
                "ago" to { c -> assertEquals(c["expected"].string, BoatData.ago(c["seconds"].number!!)) },
                "levels" to { c ->
                    val level = dataAt(c["paths"]).levelAt(c["path"].string!!)
                    assertEquals(c["expected"]["own"].string, level.own?.path)
                    assertEquals(c["expected"]["values"].array.map { it.string }, level.values.map { it.path })
                    assertEquals(c["expected"]["levels"].array.map { it.string }, level.levels)
                },
                "trails" to { c ->
                    val trail = dataAt(c["paths"]).trailTo(c["path"].string!!)
                    assertEquals(c["expected"]["levels"].array.map { it.string }, trail.levels)
                    assertEquals(c["expected"]["value"].string, trail.value)
                },
            ),
            "ladder" to mapOf(
                "levels" to { c ->
                    val attempt = notification(c).attemptAfter((c["seconds"].number!! * 1000).toLong())
                    assertEquals(c["expected"]["attention"].string!!.lowercase(), attempt.attention.name.replace("_", "").lowercase())
                    assertEquals(c["expected"]["makesSound"].bool, attempt.makesSound)
                },
                "clock" to { c ->
                    var opens = 0.0
                    val climbs = c["steps"].array.fold(Climbs()) { climbs, step ->
                        val now = timeOf(step["now"].string)!!
                        val boatAhead = timeOf((step["boatTime"] ?: step["now"]).string)!! - now
                        val next = step["opens"].number ?: 1.0
                        climbs.follow(step["notifications"].array.map(::notification), now, boatAhead, cameBack = next != opens).also { opens = next }
                    }
                    for (one in c["steps"].array.last()["notifications"].array)
                        assertEquals(timeOf(c["expected"][one["key"].string!!].string), climbs.since(notification(one)))
                },
            ),
            "notifications" to mapOf(
                "limits" to { c ->
                    val notification = BoatNotification.read(c["path"].string!!, c["value"]!!, source = c["source"].string)!!
                    assertEquals(c["title"].string, notification.title((c["meta"] as? JsonObject)?.let(::Meta)))
                },
                "read" to { c -> assertMatches(c["expected"]!!, read(c)?.let(::json) ?: JsonNull) },
                "apply" to { c ->
                    val end = c["deltas"].array.fold(BoatNotifications()) { now, delta -> now.apply(Delta.from(delta)) }
                    assertEquals(c["expected"].array.size, end.ordered.size)
                    end.ordered.zip(c["expected"].array).forEach { (n, expected) -> assertMatches(expected, json(n)) }
                },
                "order" to { c ->
                    val ordered = c["notifications"].array.mapNotNull(::read).sortedWith(BoatNotifications.ORDER)
                    assertEquals(c["expected"].array.map { it.string }, ordered.map { it.path })
                    assertEquals(c["mostUrgent"].string, ordered.firstOrNull { !it.isAcknowledged }?.path)
                },
                "names" to { c ->
                    val notification = read(c)
                    assertNotNull(notification)
                    assertEquals(c["subject"].string, notification!!.subject)
                    assertEquals(c["subjectName"].string, notification.subjectName)
                    assertEquals(c["title"].string, notification.title)
                },
            ),
            "backgrounds" to mapOf(
                "conditions" to { c ->
                    val scene = Scene.of(c["environment"], c["state"], c["forecast"], c["warnings"], timeOf(c["now"]))
                    assertEquals(Scene.from(c["expected"]), scene)
                },
                "shown" to { c ->
                    val shown = Photos.shownOf(
                        c["photos"].array.map { Photo.from(it)!! }, Background.from(c["choice"])!!, Scene.from(c["conditions"]), c["skipped"].number?.toInt() ?: 0,
                        timeOf(c["now"]), ZoneOffset.UTC, canFetch = c["canFetch"].bool ?: true,
                    )
                    assertEquals(c["expected"]["id"].number?.toLong(), shown?.photo?.id)
                    assertEquals(c["expected"]["isChosen"].bool, shown?.isChosen)
                },
                "dims" to { c ->
                    val photo = Photo.from(obj("id" to JsonPrimitive(1), "brightness" to c["brightness"]))!!
                    assertEquals(c["expected"].number!!, photo.dim(c["light"].string, Look.valueOf(c["look"].string!!.uppercase())), 1e-9)
                },
            ),
            "templates" to mapOf(
                "starts" to { c ->
                    val apps = c["apps"].array.map { BoatApp(it.string!!, it.string!!, null, "/") }
                    val home = Home.of(apps, obj("lastUsed" to c["lastUsed"]), null)
                    assertEquals(c["expected"].array, Template.startPages(reporting(c["reports"].fields), home.chart))
                },
                "found" to { c ->
                    val saved = SavedDashboards.of(c["pages"]!!)
                    assertEquals(c["expected"].array, saved.pages.zip(saved.ids) { page, id -> Template.asOrdinary(page, id, reporting(c["reports"].fields)) })
                },
            ),
            "home" to mapOf(
                "status" to { c ->
                    val data = c["items"].array.fold(BoatData.from(obj())) { data, item ->
                        val path = item["path"].string!!
                        val meta = (item["meta"] as? JsonObject)?.let(::Meta)
                        data.apply(Delta.from(obj("updates" to JsonArray(listOf(obj("values" to JsonArray(listOf(obj("path" to JsonPrimitive(path), "value" to item["value"])))))))), now = 0)
                            .let { if (meta == null) it else it.withMeta(path, meta) }
                    }
                    assertEquals(c["expected"].string, data.doing)
                },
                "apps" to { c ->
                    assertEquals(c["expected"], JsonArray(BoatApp.from(c["webapps"]!!).map {
                        obj("id" to it.id, "name" to it.name, "icon" to it.icon, "open" to it.open)
                    }))
                },
                "shown" to { c ->
                    val installed = c["installed"].array.map { BoatApp(it.string!!, it.string!!, null, "/") }
                    assertEquals(c["expected"].array.map { it.string }, Home.of(installed, c["own"], c["boat"]).items(null).filterIsInstance<Home.Item.App>().map { it.id })
                },
                "starters" to { c ->
                    assertEquals(c["expected"].array.map { it.string }, Home.starters(reporting(c["paths"].array.associate { it.string!! to JsonPrimitive(1) })))
                },
                "grid" to { c ->
                    val places = placesOf(c["sizes"].array.map { CellSize.of(it.string)!! }, c["columns"].number!!.toInt())
                    assertEquals(c["expected"].array.map { at -> at.array.map { it.number!!.toInt() } }, places.map { listOf(it.column, it.row) })
                },
                "widgets" to { c ->
                    val widget = Widget("w", c["item"]!!)
                    val drawing = BoatData.from(c["tree"]!!).draw(widget, c["definitions"])
                    // The cases have the number that matters most: the one in the worst zone, or else the first that is reported.
                    val file = WidgetFile.ALL[widget.kind]
                    val reported = file?.slots.orEmpty().filter { it.id in drawing.slots }
                    val id = (reported.find { drawing.level != null && drawing.slots[it.id]?.level == drawing.level } ?: reported.firstOrNull())?.id
                    val main = drawing.slots[id]
                    val word = file?.fields?.find { it.id == id }?.label ?: id?.takeIf { file!!.fields.any { it.of == id } }?.let(::pathName)
                    val actual = mapOf(
                        "size" to "${widget.size.columns}x${widget.size.rows}", "title" to drawing.title, "short" to drawing.short,
                        "called" to drawing.called?.name?.lowercase(), "note" to drawing.note, "word" to word,
                        "text" to main?.number?.text, "unit" to main?.unit,
                        "side" to if (main?.number?.isSided == true) main.number.side?.name?.lowercase() ?: "null" else null,
                        "state" to main?.level?.name?.lowercase(), "message" to main?.message,
                        "isStale" to "true".takeIf { main?.isStale == true }, "opens" to main?.path,
                    ).filterValues { it != null }
                    assertEquals(c["expected"].fields.mapValues { it.value.string ?: it.value.text }.toSortedMap(), actual.toSortedMap())
                },
            ),
            "housekeeping" to mapOf(
                "failing" to { c ->
                    fun statuses(json: JsonElement?) = json.array.mapNotNull(Housekeeping.Status::from)
                    var now = 0L
                    var watch = FailureWatch.after(null, statuses(c["start"]), { true }, now)
                    for (span in c["spans"].array) {
                        val end = now + span["seconds"].number!!.toLong() * 1000
                        if (span["isLost"].bool == true) {
                            now = end
                            watch = watch.resume(now)
                        }
                        while (now < end) {
                            now += 5000
                            watch = FailureWatch.after(watch, statuses(span["says"]), { it !in strings(span["off"]) }, now)
                        }
                    }
                    assertEquals(strings(c["failing"]), watch.failing)
                    assertEquals(strings(c["undecided"]), watch.undecided)
                    assertEquals(strings(c["recovered"]), watch.recovered(now))
                },
                "over" to { c ->
                    assertEquals(c["expected"].bool, housekeeping(c).isOver(c["dismissed"].string!!, strings(c["recovered"]), c["hasStore"].bool!!))
                },
                "notices" to { c ->
                    assertEquals(c["expected"], JsonArray(housekeeping(c).notices(strings(c["failing"])).map {
                        obj("id" to it.id, "kind" to it.kind.name.lowercase(), "title" to it.title, "line" to it.line, "to" to it.page)
                    }))
                },
                "restart" to { c -> assertEquals(c["expected"].string, housekeeping(c).waitingForRestart) },
            ),
            "settings" to mapOf(
                "groups" to { c ->
                    assertEquals(c["expected"], JsonArray(BoatSettings.groups(c["isSecure"].bool!!, c["version"].string).map { group ->
                        JsonObject(listOfNotNull(
                            group.title?.let { "title" to JsonPrimitive(it) }, if (group.hasVersion) "hasVersion" to JsonPrimitive(true) else null,
                            "pages" to JsonArray(group.pages.map { obj("title" to it.title, "to" to it.address) }),
                        ).toMap())
                    }))
                },
            ),
            "servers" to mapOf(
                "addresses" to { c ->
                    val expected = when (c["expected"].string) {
                        "invalid" -> Address.Invalid
                        "insecure" -> Address.Insecure
                        else -> Address.Candidates(c["expected"].array.map { it.string!! })
                    }
                    assertEquals(c["text"].string, expected, Address.of(c["text"].string!!))
                },
                "access" to { c ->
                    val access = Access.of(c["login"]!!)
                    assertEquals(c["expected"], obj(
                        "canRead" to access.canRead, "canWrite" to access.canWrite, "isAdmin" to access.isAdmin,
                        "canSignIn" to access.canSignIn, "canAsk" to access.canAsk, "name" to access.name,
                    ))
                },
            ),
        )

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> {
            val files = File(System.getProperty("contract")).listFiles { file -> file.name.endsWith(".json") }!!
            return files.filter { it.name !in setOf("tokens.json", "abbreviations.json") }.sorted().flatMap { file ->
                val contract = Json.parseToJsonElement(file.readText())
                contract.fields.filterKeys { it != "about" }.flatMap { (list, cases) ->
                    val check = checks[file.nameWithoutExtension]?.get(list) ?: error("Nothing checks $list in ${file.name}")
                    cases.array.mapIndexed { index, case ->
                        arrayOf<Any>("${file.nameWithoutExtension} $list ${case["name"].string ?: case["text"].string ?: index}", check, case)
                    }
                }
            }
        }

        private fun strings(list: JsonElement?) = list.array.map { it.string!! }.toSet()

        private fun housekeeping(c: JsonElement): Housekeeping {
            fun event(type: String, field: String) = c[field]?.let { obj("type" to type, "data" to it) } ?: JsonObject(emptyMap())
            return Housekeeping().withPlugins(c["plugins"]!!).withWebapps(c["webapps"] ?: JsonArray(emptyList())).withStore(c["store"])
                .hear(event("PROVIDERSTATUS", "statuses")).hear(event("HISTORYPROVIDERS", "history")).withDismissed(strings(c["dismissed"]))
        }

        private fun conditions(json: JsonElement?) = Conditions(json["displayMode"], json["mode"], json["state"])

        private fun dataAt(paths: JsonElement?) =
            BoatData.from(JsonObject(emptyMap())).apply(
                Delta(null, listOf(Delta.Update("", null, paths.array.map { Delta.Value(it.string!!, JsonPrimitive(1), false) }, emptyList()))),
                now = 0,
            )

        private fun read(c: JsonElement) =
            BoatNotification.read(c["path"].string!!, c["value"]!!, c["timestamp"].string, c["source"].string)

        internal fun notification(c: JsonElement): BoatNotification {
            val status = obj("silenced" to c["isSilenced"], "acknowledged" to c["isAcknowledged"])
            val method = JsonArray(if (c["hasSound"].bool == false) emptyList() else listOf(JsonPrimitive("sound")))
            val value = obj("state" to c["level"], "method" to method, "status" to status, "createdAt" to c["createdAt"])
            return BoatNotification.read("notifications.${c["key"].string ?: "a"}", value, c["timestamp"].string, c["source"].string)!!
        }

        private fun obj(vararg fields: Pair<String, Any?>) = JsonObject(
            fields.filter { it.second != null }.associate { (key, value) ->
                key to when (value) {
                    is JsonElement -> value
                    is Boolean -> JsonPrimitive(value)
                    is Number -> JsonPrimitive(value)
                    else -> JsonPrimitive(value.toString())
                }
            },
        )

        private fun json(reading: Reading) = obj(
            "value" to reading.value, "timestamp" to reading.timestamp, "heardAt" to reading.heardAt,
            "timedOut" to reading.isTimedOut, "lastTimestamp" to reading.lastTimestamp,
        )

        private fun json(item: Item) = JsonObject(
            json(item.reading) + obj(
                "path" to item.path, "\$source" to item.source, "meta" to item.meta?.fields,
                "values" to JsonObject(item.values.mapValues { json(it.value) }),
            ),
        )

        private fun json(n: BoatNotification) = obj(
            "path" to n.path, "source" to n.source, "id" to n.id, "level" to n.level.name.lowercase(),
            "message" to n.message, "timestamp" to n.timestamp, "createdAt" to n.createdAt, "hasSound" to n.hasSound,
            "isSilenced" to n.isSilenced, "isAcknowledged" to n.isAcknowledged, "acknowledgedAt" to n.acknowledgedAt,
            "canSilence" to n.canSilence, "canAcknowledge" to n.canAcknowledge, "canClear" to n.canClear,
        )

        /** Checks the fields the expected value has, and passes over any others the actual value has. */
        private fun assertMatches(expected: JsonElement, actual: JsonElement, path: String = "") {
            if (expected !is JsonObject || actual !is JsonObject) {
                if (expected is JsonArray || expected is JsonObject) assertEquals(path, expected, actual)
                else assertEquals(path, expected.text, actual.text)
                return
            }
            if (path.endsWith(".values")) assertEquals("sources at $path", expected.keys, actual.keys)
            expected.forEach { (key, value) -> assertMatches(value, actual[key] ?: JsonNull, "$path.$key") }
        }
    }
}
