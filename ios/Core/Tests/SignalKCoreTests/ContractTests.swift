import Foundation
import Testing

@testable import SignalKCore

@Suite struct WholeContract {
    /// The lists the suites below run. A new one fails here until something runs it.
    private let checked: [String: Set<String>] = [
        "units": ["convert", "format", "duration"],
        "look": ["lookFor", "readConditions"],
        "data": ["flatten", "applyDelta", "names", "values", "matches", "ago", "levels", "trails", "sides"],
        "ladder": ["levels", "clock"],
        "notifications": ["read", "apply", "order", "names", "limits"],
        "home": ["apps", "shown", "starters", "grid", "widgets", "status"],
        "templates": ["starts", "found"],
        "backgrounds": ["conditions", "shown", "dims"],
        "housekeeping": ["failing", "over", "notices", "restart"],
        "connections": ["titles", "health", "devices", "details", "data"],
        "settings": ["groups"],
        "servers": ["addresses", "access"]
    ]

    @Test func everyListIsChecked() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Case.folder.path)
            .filter { $0.hasSuffix(".json") && !["tokens.json", "abbreviations.json"].contains($0) }.map { String($0.dropLast(5)) }
        #expect(Set(files) == Set(checked.keys))
        for file in files {
            let lists = Case.contract(file).object!.keys.filter { $0 != "about" }
            #expect(Set(lists) == checked[file], "\(file).json")
        }
    }

    @Test(arguments: [1e19, 1e400, -Double.infinity, .nan]) func survivesAnyNumber(_ number: Double) {
        let position = object(["latitude": .number(number), "longitude": .number(0)])
        #expect(!BoatData.text(position).contains("°"))
        #expect(Units.duration(number, "HMSMillis") == nil)
        #expect(!Units.format(number, DisplayUnits(formula: "formatDurationHMS(value)")).isEmpty)
        #expect(!BoatData.ago(seconds: number).isEmpty)
        let wind = BoatData.valueParts(.number(number), Meta(["units": "rad"]), path: "environment.wind.angleApparent")
        #expect(number.isFinite || wind.first?.side == nil)
    }
}

@Suite struct UnitsContract {
    @Test(arguments: Case.all("units", "convert")) func convert(_ c: Case) throws {
        let converted = Units.convert(c.number("value"), c.string("formula"))
        guard let expected = c.expected.number else {
            #expect(converted == nil)
            return
        }
        #expect(abs(try #require(converted) - expected) <= c["within"]?.number ?? 0)
    }

    @Test(arguments: Case.all("units", "format")) func format(_ c: Case) {
        let display = c["displayUnits"].map(DisplayUnits.init)
        #expect(Units.format(c.number("value"), display, units: c["units"]?.string) == c.expected.string)
    }

    @Test(arguments: Case.all("units", "duration")) func duration(_ c: Case) {
        #expect(Units.duration(c.number("seconds"), c.string("style")) == c.expected.string)
    }
}

@Suite struct LookContract {
    private func conditions(_ json: JSON?) -> Conditions {
        Conditions(displayMode: json?["displayMode"], mode: json?["mode"], state: json?["state"])
    }

    @Test(arguments: Case.all("look", "lookFor")) func look(_ c: Case) {
        let look = Look(conditions(c["conditions"]), devicePrefersDark: c["devicePrefersDark"]!.bool!)
        #expect(look.rawValue == c.expected.string)
    }

    @Test(arguments: Case.all("look", "readConditions")) func readConditions(_ c: Case) {
        var current = conditions(c["start"])
        for delta in c["deltas"]!.array! { current.apply(Delta(delta)) }
        #expect(current == conditions(c.expected))
    }
}

@Suite struct DataContract {
    private func json(_ reading: Reading) -> KeyValuePairs<String, JSON?> {
        [
            "value": reading.value, "timestamp": JSON(reading.timestamp), "heardAt": reading.heardAt.map(JSON.number),
            "timedOut": .bool(reading.isTimedOut), "lastTimestamp": JSON(reading.lastTimestamp)
        ]
    }

    private func json(_ item: Item) -> JSON {
        var values = JSON.Object()
        for (source, reading) in item.values { values[source] = object(json(reading)) }
        let rest = object([
            "path": .string(item.path), "$source": JSON(item.source), "meta": item.meta.map { .object($0.fields) },
            "values": .object(values)
        ])
        return .object(object(json(item.reading)).object!.merging(rest.object!))
    }

    private func data(at paths: [String]) -> BoatData {
        var data = BoatData()
        for path in paths {
            data.apply(Delta(object(["updates": .array([object(["values": .array([object(["path": .string(path), "value": .number(1)])])])])])), now: 0)
        }
        return data
    }

    @Test(arguments: Case.all("data", "flatten")) func flatten(_ c: Case) {
        let items = BoatData.flatten(c["tree"]!)
        let expected = c.expected.array!
        #expect(items.map(\.path) == expected.map { $0["path"]!.string! })
        for (item, expected) in zip(items, expected) { expectMatch(json(item), expected) }
    }

    @Test(arguments: Case.all("data", "applyDelta")) func applyDelta(_ c: Case) {
        var data = BoatData(tree: c["tree"]!)
        for step in c["steps"]!.array! {
            let meta = (step["meta"]?.object?.entries ?? []).map { ($0.key, Meta($0.value.object!)) }
            let changed = data.apply(
                Delta(step["delta"]!), now: step["now"]!.number!, newestWins: step["newestWins"]?.bool ?? false,
                meta: Dictionary(uniqueKeysWithValues: meta))
            #expect(changed)
        }
        for (path, expected) in c.expected.object!.entries {
            expectMatch(data.items[path].map(json) ?? .null, expected, path)
        }
    }

    @Test(arguments: Case.all("data", "names")) func names(_ c: Case) {
        let path = c.string("path")
        let item = Item(path: path, value: .null, meta: Meta(c.json.object!))
        #expect(item.name == c.string("itemName"))
        #expect(item.leafName == c.string("leafName"))
        #expect(BoatData.levelName(path) == c.string("levelName"))
    }

    @Test(arguments: Case.all("data", "values")) func values(_ c: Case) {
        #expect(BoatData.text(c["value"]!, c["meta"]?.object.map(Meta.init)) == c.expected.string)
    }

    @Test(arguments: Case.all("data", "sides")) func sides(_ c: Case) {
        #expect(BoatData.text(c["value"]!, c["meta"]?.object.map(Meta.init), path: c.string("path")) == c.expected.string)
    }

    @Test(arguments: Case.all("data", "matches")) func matches(_ c: Case) throws {
        let item = try #require(BoatData(tree: c["tree"]!).items[c.string("path")])
        #expect(item.matches(c.string("query")) == c.expected.bool)
    }

    @Test(arguments: Case.all("data", "ago")) func ago(_ c: Case) {
        #expect(BoatData.ago(seconds: c.number("seconds")) == c.expected.string)
    }

    @Test(arguments: Case.all("data", "levels")) func levels(_ c: Case) {
        let level = data(at: c.paths("paths")).level(at: c.string("path"))
        #expect(level.own?.path == c.expected["own"]?.string)
        #expect(level.values.map(\.path) == c.expected["values"]!.array!.map { $0.string! })
        #expect(level.levels == c.expected["levels"]!.array!.map { $0.string! })
    }

    @Test(arguments: Case.all("data", "trails")) func trails(_ c: Case) {
        let trail = data(at: c.paths("paths")).trail(to: c.string("path"))
        #expect(trail.levels == c.expected["levels"]!.array!.map { $0.string! })
        #expect(trail.value == c.expected["value"]!.string)
    }
}

@Suite struct NotificationsContract {
    private func json(_ n: BoatNotification) -> JSON {
        object([
            "path": .string(n.path), "source": JSON(n.source), "id": JSON(n.serverID), "level": .string(n.level.rawValue),
            "message": .string(n.message), "timestamp": JSON(n.timestamp), "createdAt": JSON(n.createdAt),
            "hasSound": .bool(n.hasSound), "isSilenced": .bool(n.isSilenced), "isAcknowledged": .bool(n.isAcknowledged),
            "acknowledgedAt": JSON(n.acknowledgedAt), "canSilence": .bool(n.canSilence),
            "canAcknowledge": .bool(n.canAcknowledge), "canClear": .bool(n.canClear)
        ])
    }

    private func read(_ json: JSON) -> BoatNotification? {
        BoatNotification(
            path: json["path"]!.string!, value: json["value"]!, timestamp: json["timestamp"]?.string,
            source: json["source"]?.string)
    }

    @Test(arguments: Case.all("notifications", "read")) func read(_ c: Case) {
        expectMatch(read(c.json).map(json) ?? .null, c.expected)
    }

    @Test(arguments: Case.all("notifications", "apply")) func apply(_ c: Case) {
        var notifications = BoatNotifications()
        for delta in c["deltas"]!.array! { notifications.apply(Delta(delta)) }
        let expected = c.expected.array!
        #expect(notifications.ordered.count == expected.count)
        for (notification, expected) in zip(notifications.ordered, expected) { expectMatch(json(notification), expected) }
    }

    @Test(arguments: Case.all("notifications", "order")) func order(_ c: Case) {
        let ordered = BoatNotifications.inOrder(c["notifications"]!.array!.compactMap(read))
        #expect(ordered.map(\.path) == c.paths("expected"))
        #expect(ordered.first { !$0.isAcknowledged }?.path == c["mostUrgent"]!.string)
    }

    @Test(arguments: Case.all("notifications", "names")) func names(_ c: Case) throws {
        let notification = try #require(read(c.json))
        #expect(notification.subject == c.string("subject"))
        #expect(notification.subjectName == c.string("subjectName"))
        #expect(notification.title == c.string("title"))
    }

    @Test(arguments: Case.all("notifications", "limits")) func limits(_ c: Case) throws {
        let notification = try #require(BoatNotification(path: c.string("path"), value: c["value"]!, source: c.string("source")))
        #expect(notification.title(about: c["meta"]?.object.map(Meta.init)) == c.string("title"))
    }
}

@Suite struct LadderContract {
    private func notification(_ json: JSON) -> BoatNotification {
        let status = object(["silenced": json["isSilenced"], "acknowledged": json["isAcknowledged"]])
        let method: JSON = json["hasSound"]?.bool == false ? .array([]) : .array(["sound"])
        return BoatNotification(
            path: "notifications.\(json["key"]?.string ?? "a")",
            value: object(["state": json["level"], "method": method, "status": status, "createdAt": json["createdAt"]]),
            timestamp: json["timestamp"]?.string, source: json["source"]?.string)!
    }

    @Test(arguments: Case.all("ladder", "levels")) func levels(_ c: Case) {
        let attempt = notification(c.json).attempt(after: c.number("seconds"))
        #expect("\(attempt.attention)" == c.expected["attention"]?.string)
        #expect(attempt.makesSound == c.expected["makesSound"]?.bool)
    }

    @Test(arguments: Case.all("ladder", "clock")) func clock(_ c: Case) throws {
        var climbs = Climbs()
        var opens = 0.0
        for step in c["steps"]!.array! {
            let now = try #require(date(step["now"]!.string!))
            let boatTime = try #require(date((step["boatTime"] ?? step["now"])!.string!))
            let next = step["opens"]?.number ?? 1
            climbs.follow(
                step["notifications"]!.array!.map(notification), now: now, boatAhead: boatTime.timeIntervalSince(now), cameBack: next != opens)
            opens = next
        }
        for one in c["steps"]!.array!.last!["notifications"]!.array! {
            let since = try #require(climbs.since(notification(one)))
            let expected = try #require(date(c.expected[one["key"]!.string!]!.string!))
            #expect(abs(since.timeIntervalSince(expected)) < 0.001)
        }
    }

    @Test func saysWhenToTryHarder() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        func steps(_ json: JSON) -> [Double] {
            let one = notification(json)
            var climbs = Climbs()
            climbs.follow([one], now: start)
            return [0, 60, 300].map { climbs.nextStep(one, after: start + $0)?.timeIntervalSince(start) ?? 0 }
        }
        #expect(steps(.object(["level": "warn"])) == [60, 300, 0])
        #expect(steps(.object(["level": "alarm"])) == [60, 0, 0])
        #expect(steps(.object(["level": "alarm", "isSilenced": true])) == [0, 0, 0])
        #expect(steps(.object(["level": "emergency"])) == [0, 0, 0])
    }
}

@Suite struct BackgroundsContract {
    @Test(arguments: Case.all("backgrounds", "conditions")) func conditions(_ c: Case) {
        let scene = PhotoScene(environment: c["environment"], state: c["state"], forecast: c["forecast"], warnings: c["warnings"], now: date(c.string("now"))!)
        #expect(scene == PhotoScene(c.expected))
    }

    @Test(arguments: Case.all("backgrounds", "shown")) func shown(_ c: Case) {
        let shown = Photos.shown(
            c["photos"]!.array!.map { Photo($0)! }, Background(c["choice"])!, scene: PhotoScene(c["conditions"]!), skipped: Int(c["skipped"]?.number ?? 0),
            now: date(c.string("now"))!, zone: .gmt, canFetch: c["canFetch"]?.bool ?? true)
        #expect(shown?.photo.id == c.expected["id"]?.number.map { Int($0) })
        #expect(shown?.isChosen == c.expected["isChosen"]?.bool)
    }

    @Test(arguments: Case.all("backgrounds", "dims")) func dims(_ c: Case) {
        let photo = Photo(.object(["id": .number(1), "brightness": c["brightness"]!]))!
        #expect(abs(photo.dim(light: c["light"]?.string, look: Look(rawValue: c.string("look"))!) - c.number("expected")) < 1e-9)
    }
}

/// A boat that reports these.
private func reporting(_ values: [(String, JSON)]) -> BoatData {
    var data = BoatData()
    _ = data.apply(
        Delta(object(["updates": .array([object(["values": .array(values.map { object(["path": .string($0), "value": $1]) })])])])), now: 0)
    return data
}

@Suite struct TemplateContract {
    @Test(arguments: Case.all("templates", "starts")) func starts(_ c: Case) {
        let apps = WebApp.all(.array(c.paths("apps").map { object(["name": .string($0)]) }))
        let home = Home(installed: apps, own: c["lastUsed"].map { object(["lastUsed": $0]) }, boat: nil)
        #expect(Template.startPages(reporting(c["reports"]!.object!.entries), chart: home.chart) == c.expected.array)
    }

    @Test(arguments: Case.all("templates", "found")) func found(_ c: Case) {
        let data = reporting(c["reports"]!.object!.entries)
        let saved = SavedDashboards(c["pages"]!)
        #expect(zip(saved.pages, saved.ids).map { Template.asOrdinary($0, id: $1, data) } == c.expected.array)
    }
}

@Suite struct HomeContract {
    @Test(arguments: Case.all("home", "apps")) func apps(_ c: Case) {
        let apps = WebApp.all(c["webapps"]!).map {
            object(["id": JSON($0.id), "name": JSON($0.name), "icon": JSON($0.icon), "open": JSON($0.open)])
        }
        #expect(JSON.array(apps) == c.expected)
    }

    @Test(arguments: Case.all("home", "shown")) func shown(_ c: Case) {
        let apps = WebApp.all(.array(c.paths("installed").map { object(["name": .string($0)]) }))
        let shown = Home(installed: apps, own: c["own"], boat: c["boat"]).items(nil)
        #expect(shown.compactMap { if case .app(let app) = $0 { app.id } else { nil } } == c.paths("expected"))
    }

    @Test(arguments: Case.all("home", "starters")) func starters(_ c: Case) {
        #expect(Home.starters(reporting(c.paths("paths").map { ($0, JSON.number(1)) })) == c.paths("expected"))
    }

    @Test(arguments: Case.all("home", "grid")) func grid(_ c: Case) {
        let places = HomeGrid.places(c.paths("sizes").map { CellSize($0)! }, columns: Int(c.number("columns")))
        #expect(places.map { [Double($0.column), Double($0.row)] } == c.expected.array!.map { $0.array!.map { $0.number! } })
    }

    @Test(arguments: Case.all("home", "status")) func status(_ c: Case) {
        var data = BoatData()
        for item in c["items"]!.array! {
            let (path, value) = (item["path"]!.string!, item["value"]!)
            _ = data.apply(Delta(.object(["updates": .array([.object(["values": .array([.object(["path": .string(path), "value": value])])])])])), now: 0)
            if let meta = item["meta"]?.object { data.setMeta(Meta(meta), at: path) }
        }
        #expect(data.doing == c.expected.string)
    }

    @Test(arguments: Case.all("home", "widgets")) func widgets(_ c: Case) {
        let widget = Widget(id: "w", c["item"]!)
        let drawing = BoatData(tree: c["tree"]!).draw(widget, definitions: c["definitions"])
        // The cases have the number that matters most: the one in the worst zone, or else the first that is reported.
        let file = WidgetFile.all[widget.kind]
        let reported = file?.slots.filter { drawing.slots[$0.id] != nil } ?? []
        let id = (reported.first { drawing.level != nil && drawing.slots[$0.id]?.level == drawing.level } ?? reported.first)?.id
        let main = id.flatMap { drawing.slots[$0] }
        let word = id.flatMap { id in file!.fields.first { $0.id == id }?.label ?? (file!.fields.contains { $0.of == id } ? pathName(id) : nil) }
        let actual = object([
            "size": .string("\(widget.size.columns)x\(widget.size.rows)"), "title": .string(drawing.title), "short": JSON(drawing.short),
            "called": JSON(drawing.called?.rawValue), "note": JSON(drawing.note), "word": JSON(word),
            "text": JSON(main?.number.text), "unit": JSON(main?.unit),
            "side": main?.number.isSided == true ? JSON(main?.number.side?.rawValue) ?? .null : nil, "state": JSON(main?.level?.rawValue),
            "message": JSON(main?.message), "isStale": main?.isStale == true ? true : nil, "opens": JSON(main?.path)
        ])
        #expect(Dictionary(uniqueKeysWithValues: actual.object!.entries.map { ($0.key, $0.value.text) })
            == Dictionary(uniqueKeysWithValues: c.expected.object!.entries.map { ($0.key, $0.value.text) }))
    }
}

@Test func anAppShownOnAPageIsAnIcon() {
    let items = [
        object(["type": .string("frame"), "id": .string("x1"), "app": .string("b")]),
        object(["type": .string("app"), "id": .string("a")]),
        object(["type": .string("app"), "id": .string("b")]),
        object(["type": .string("frame"), "id": .string("x2")]),
    ]
    let home = object(["pages": .array([object(["items": .array(items)])])])
    let apps = WebApp.all(.array(["a", "b"].map { object(["name": .string($0)]) }))
    #expect(Home(installed: apps, own: home, boat: nil).items(nil).map(\.id) == ["b", "a"])
}

@Test func eachDashboardHasItsOwnNumbers() {
    func speed(_ id: String) -> JSON {
        let path: JSON.Object = ["value": .object(["path": "navigation.speedOverGround"])]
        return .object(["type": "widget", "id": .string(id), "widget": "number", "paths": .object(path)])
    }
    let pages: [JSON] = [
        object(["items": .array([speed("one")])]),
        object(["name": "Sailing", "icon": "sailboat", "items": .array([speed("two")])]),
    ]
    let dashboards = Home(installed: [], own: object(["pages": .array(pages)]), boat: nil).dashboards(nil)
    #expect(dashboards.map(\.name) == ["Home", "Sailing"])
    #expect(dashboards.map { $0.items.map(\.id) } == [["one"], ["two"]])
    #expect(dashboards.map(\.icon) == ["home", "sailboat"])
    #expect(dashboards.map(\.id) == ["home", "page-2"])
}

@Test func aStarterHasAValueWhereOneOfItsPathsDoes() {
    #expect(Home.starters(reporting([("navigation.speedOverGround", .null), ("navigation.speedThroughWater", .number(1))])) == ["navigation.speedThroughWater"])
    #expect(Home.starters(reporting([("navigation.speedThroughWater", .null), ("navigation.speedOverGround", .null)])) == ["navigation.speedOverGround"])
}

@Suite struct ServersContract {
    @Test(arguments: Case.all("servers", "addresses")) func addresses(_ c: Case) {
        let expected: Address =
            switch c.expected {
            case .string("invalid"): .invalid
            case .string("insecure"): .insecure
            default: .tries(c.paths("expected"))
            }
        #expect(Address(c.string("text")) == expected)
    }

    @Test(arguments: Case.all("servers", "access")) func access(_ c: Case) {
        let access = Access(c["login"]!)
        let actual = object([
            "canRead": .bool(access.canRead), "canWrite": .bool(access.canWrite), "isAdmin": .bool(access.isAdmin),
            "canSignIn": .bool(access.canSignIn), "canAsk": .bool(access.canAsk), "name": JSON(access.name)
        ])
        #expect(actual == c.expected)
    }

    /// A proxy's own page says nothing about a sign-in.
    @Test func tellsAnAnswerFromSomethingElse() throws {
        #expect(Access.isAnswer(object(["status": "notLoggedIn"])))
        for text in ["null", #""<html>""#, "{}", #"{"error":"down"}"#, #"{"status":502}"#] {
            let answer = try JSON.parse(Data(text.utf8))
            #expect(!Access.isAnswer(answer))
        }
    }
}

@Suite struct HousekeepingContract {
    private func housekeeping(_ c: Case) -> Housekeeping {
        var housekeeping = Housekeeping()
        housekeeping.hear(plugins: c["plugins"]!)
        housekeeping.hear(webapps: c["webapps"] ?? .array([]))
        housekeeping.hear(store: c["store"])
        if let statuses = c["statuses"] { housekeeping.hear(event: object(["type": "PROVIDERSTATUS", "data": statuses])) }
        if let history = c["history"] { housekeeping.hear(event: object(["type": "HISTORYPROVIDERS", "data": history])) }
        housekeeping.hear(dismissed: strings(c["dismissed"]))
        return housekeeping
    }

    private func strings(_ list: JSON?) -> Set<String> { Set((list?.array ?? []).compactMap(\.string)) }

    @Test(arguments: Case.all("housekeeping", "failing")) func failing(_ c: Case) {
        var now = 0.0
        func statuses(_ json: JSON?) -> [Housekeeping.Status] { (json?.array ?? []).compactMap(Housekeeping.Status.init) }
        var watch = FailureWatch(after: nil, statuses: statuses(c["start"]), isOn: { _ in true }, now: now)
        for span in c["spans"]!.array! {
            let end = now + span["seconds"]!.number!
            if span["isLost"]?.bool == true {
                now = end
                watch.resume(at: now)
            }
            let off = strings(span["off"])
            while now < end {
                now += 5
                watch = FailureWatch(after: watch, statuses: statuses(span["says"]), isOn: { !off.contains($0) }, now: now)
            }
        }
        #expect(watch.failing == strings(c["failing"]))
        #expect(watch.undecided == strings(c["undecided"]))
        #expect(watch.recovered(at: now) == strings(c["recovered"]))
    }

    @Test(arguments: Case.all("housekeeping", "over")) func over(_ c: Case) {
        let isOver = housekeeping(c).isOver(c.string("dismissed"), recovered: strings(c["recovered"]), hasStore: c["hasStore"]!.bool!)
        #expect(isOver == c.expected.bool)
    }

    @Test(arguments: Case.all("housekeeping", "notices")) func notices(_ c: Case) {
        let notices = housekeeping(c).notices(reported: strings(c["failing"])).map { notice in
            object([
                "id": .string(notice.id), "kind": .string(notice.kind.rawValue), "title": .string(notice.title),
                "line": notice.line.map(JSON.string) ?? .null, "to": .string(notice.page)
            ])
        }
        #expect(JSON.array(notices) == c.expected)
    }

    @Test(arguments: Case.all("housekeeping", "restart")) func restart(_ c: Case) {
        #expect(housekeeping(c).waitingForRestart == c.expected.string)
    }
}

@Suite struct ConnectionsContract {
    @Test(arguments: Case.all("connections", "titles")) func titles(_ c: Case) throws {
        let connection = try #require(BoatConnection(object(["id": "a", "type": c["type"], "options": object(["type": c["kind"]])])))
        #expect(connection.kind == c.expected.string)
    }

    @Test(arguments: Case.all("connections", "health")) func health(_ c: Case) throws {
        var housekeeping = Housekeeping()
        if let statuses = c["statuses"] { housekeeping.hear(event: object(["type": "PROVIDERSTATUS", "data": statuses])) }
        let health = housekeeping.health(of: try #require(BoatConnection(c["connection"]!)), rate: c["rate"]?.number)
        #expect(object(["text": .string(health.text), "isProblem": .bool(health.isProblem)]) == c.expected)
    }

    @Test(arguments: Case.all("connections", "devices")) func devices(_ c: Case) {
        let names = Dictionary(uniqueKeysWithValues: c["aliases"]!.object!.entries.map { ($0.key, $0.value.string!) })
        let sources = Sources(tree: c["tree"], names: names)
        var readings = JSON.Object()
        for source in c.paths("sources") { readings[source] = object(["value": .number(1)]) }
        let values = object(["value": .number(1), "values": .object(readings)])
        let rows = BoatData(tree: object(["a": object(["b": values])])).sources(on: c.string("connection")).map {
            object(["source": .string($0), "title": .string(sources.title(of: $0)), "line": sources.line(of: $0).map(JSON.string) ?? .null])
        }
        #expect(JSON.array(rows) == c.expected)
    }

    @Test(arguments: Case.all("connections", "details")) func details(_ c: Case) {
        let rows = Sources(tree: c["tree"]).details(of: c.string("source")).map { JSON.array([.string($0.title), .string($0.value)]) }
        #expect(JSON.array(rows) == c.expected)
    }

    @Test(arguments: Case.all("connections", "data")) func data(_ c: Case) {
        let rows = BoatData(tree: c["boat"]!).reported(by: c.string("source")).map {
            object(["path": .string($0.path), "value": $0.value, "source": JSON($0.source)])
        }
        #expect(JSON.array(rows) == c.expected)
    }
}

@Suite struct SettingsContract {
    @Test(arguments: Case.all("settings", "groups")) func groups(_ c: Case) {
        let groups = BoatSettings.groups(isSecure: c["isSecure"]!.bool!, version: c["version"]?.string).map { group in
            object([
                "title": group.title.map(JSON.string), "hasVersion": group.hasVersion ? .bool(true) : nil,
                "pages": .array(group.pages.map { object(["title": .string($0.title), "to": .string($0.address)]) })
            ])
        }
        #expect(JSON.array(groups) == c.expected)
    }
}

@Test func aHomeNobodyArrangedHasWhatTheBoatReports() {
    let home = Home(installed: WebApp.all(.array([object(["name": "@signalk/freeboard-sk"])])), own: nil, boat: nil)
    #expect(home.dashboards(nil).map(\.name) == ["Home"])
    let engines = (1...25).map { ("propulsion.\($0).revolutions", JSON.number(1)) }
    let dashboards = home.dashboards(reporting(engines))
    #expect(dashboards.map(\.name) == ["Home", "Underway", "Engines", "Dashboard 4"])
    #expect(dashboards.map(\.icon) == ["home", "sailboat", "engine", nil])
    // The chart that the web shows in place is its icon here.
    #expect(dashboards[1].items.map(\.id) == ["@signalk/freeboard-sk"])
    #expect(dashboards[3].items.map(\.id) == ["engines:propulsion.25"])
}

@Test func aDashboardSavedByItsTemplateWaitsForTheBoat() {
    let pages: [JSON] = [object(["id": "one", "preset": "engines", "items": .array([])]), object(["id": "two", "items": .array([])])]
    let home = Home(installed: [], own: object(["pages": .array(pages)]), boat: nil)
    #expect(home.readsData)
    #expect(home.dashboards(nil).map(\.isWaiting) == [true, false])
    let found = home.dashboards(reporting([("propulsion.port.revolutions", .number(1))]))
    #expect(found.map { $0.items.map(\.id) } == [["one:engines:propulsion.port"], []])
    #expect(found.map(\.isWaiting) == [false, false])
}

/// Underway opens the chart this person opened last, also right after they take their dashboards away.
@Test func takingDashboardsAwayKeepsTheChart() {
    let apps = WebApp.all(.array(["@signalk/freeboard-sk", "signalk-binnacle"].map { object(["name": .string($0)]) }))
    let own = object(["pages": .array([]), "lastUsed": object(["@signalk/freeboard-sk": .number(100), "signalk-binnacle": .number(200)])])
    let home = Home(installed: apps, own: own, boat: nil).replacing(own: nil, boat: nil)
    #expect(!home.isArranged)
    #expect(home.chart?.id == "signalk-binnacle")
}
