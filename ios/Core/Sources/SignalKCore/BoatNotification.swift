import Foundation

/// The levels that need someone, from least to most urgent, as Signal K names them.
public enum UrgentLevel: String, Sendable, CaseIterable, Comparable {
    case alert, warn, alarm, emergency

    public var name: String { self == .warn ? "Warning" : rawValue.capitalized }

    public static func < (a: UrgentLevel, b: UrgentLevel) -> Bool {
        allCases.firstIndex(of: a)! < allCases.firstIndex(of: b)!
    }
}

/// Something on the boat that needs someone, as Signal K reports it.
public struct BoatNotification: Sendable, Equatable, Identifiable {
    /// Where Signal K keeps it, such as notifications.environment.depth.belowTransducer.
    public let path: String
    /// What raised it. Several sources can each raise one at the same path, and each ends on its own.
    public let source: String?
    /// What answers are sent to. Missing when the server isn't managing notifications, and then it can't be answered.
    public let serverID: String?
    public let level: UrgentLevel
    public let message: String
    /// When the server last changed it: when it reached this level, or when someone silenced it.
    public let timestamp: String?
    /// When it was raised. Only some carry one.
    public let createdAt: String?
    /// Whether it asks for sound. Silencing takes this away.
    public let hasSound: Bool
    public let isSilenced: Bool
    public let isAcknowledged: Bool
    public let acknowledgedAt: String?
    public let canSilence: Bool
    public let canAcknowledge: Bool

    /// Tells it from every other one on this boat.
    public var id: String { Self.key(path, source) }

    /// Whether it was raised apart from another at the same place. Most keep one id for good and carry no time, and don't show it.
    func isAnother(than last: BoatNotification) -> Bool {
        areDifferent(serverID, last.serverID) || areDifferent(createdAt, last.createdAt)
    }

    static let prefix = "notifications."
    /// Signal K's own business, such as someone asking for access. Admins see it from what the server tells them directly.
    private static let housekeeping = ["notifications.security.", "notifications.server."]

    static func key(_ path: String, _ source: String?) -> String { "\(path) \(source ?? "")" }

    /// Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or anything else.
    public init?(path: String, value: JSON, timestamp: String? = nil, source: String? = nil) {
        guard path.hasPrefix(Self.prefix), !Self.housekeeping.contains(where: path.hasPrefix),
            let level = value["state"]?.string.flatMap(UrgentLevel.init)
        else { return nil }
        let status = value["status"]
        self.path = path
        self.source = source
        self.level = level
        self.timestamp = timestamp
        serverID = value["id"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        message = (value["message"]?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        createdAt = value["createdAt"]?.string
        hasSound = value["method"]?.array?.contains(.string("sound")) ?? false
        isSilenced = status?["silenced"]?.bool ?? false
        isAcknowledged = status?["acknowledged"]?.bool ?? false
        acknowledgedAt = status?["acknowledgedAt"]?.string
        // The server leaves both of its own flags on after an answer, and refuses to silence an emergency.
        let isOpen = serverID != nil && !isAcknowledged
        canSilence = isOpen && status?["canSilence"]?.bool == true && hasSound && !isSilenced && level != .emergency
        canAcknowledge = isOpen && status?["canAcknowledge"]?.bool == true
    }

    /// The names Signal K sets aside for emergencies, in words.
    private static let known = [
        "mob": "Man overboard", "fire": "Fire", "sinking": "Sinking", "flooding": "Flooding", "collision": "Collision",
        "grounding": "Grounding", "listing": "Listing", "adrift": "Adrift", "piracy": "Piracy", "abandon": "Abandon ship"
    ]

    /// The path of the value it's about, which a limit's notification mirrors: environment.depth.belowTransducer.
    public var subject: String {
        var names = parts(of: String(path.dropFirst(Self.prefix.count)))
        // One raised through the server ends in its own id, which names nothing.
        if names.count > 1, names.last == serverID { names.removeLast() }
        return names.joined(separator: ".")
    }

    /// What it's about, in words: "Depth › Below transducer", or "Man overboard".
    public var subjectName: String {
        if let name = Self.known[subject] { return name }
        return pathInWords
    }

    private var pathInWords: String {
        let names = parts(of: subject)
        return (names.count > 1 ? Array(names.dropFirst()) : names).map(pathName).joined(separator: " › ")
    }

    /// Whether it's about something with a name of its own, which no metadata adds to.
    public var isKnown: Bool { Self.known[subject] != nil }

    /// Whether an alert can wait a moment for what is known about the value, since it says more then. An emergency never does.
    public var waitsForWords: Bool { level != .emergency && !isKnown && (isFromLimit || message.isEmpty || message.hasPrefix(subject)) }

    /// What it's about, by the name stored for the value when there is one.
    public func subjectName(about meta: Meta?) -> String { (isKnown ? nil : meta?.displayName) ?? subjectName }

    /// The headline for someone who sees the value as its metadata says: its message, the limit it passed, or what it's about.
    public func title(about meta: Meta?) -> String {
        guard let meta else { return title }
        let name = subjectName(about: meta)
        if message.isEmpty || message == subject { return name }
        if isFromLimit, let words = limitInWords(meta) { return "\(name) \(words)" }
        return message.hasPrefix("\(subject) ") ? name + message.dropFirst(subject.count) : message
    }

    /// Whether the server raised it because a value passed a limit.
    public var isFromLimit: Bool { source == "self.notificationhandler" }

    /// The server's own sentence for a limit, in the units the person sees. Nothing when the message is another one.
    private func limitInWords(_ meta: Meta) -> String? {
        // The server writes out an end saved as null, and compares values with it as with 0.
        func number(_ text: Substring) -> Double { Double(text) ?? 0 }
        func words(_ number: Double) -> String { BoatData.text(.number(number), meta, path: subject) }
        // The numbers are as JavaScript writes them, and the server starts it with the value's name, or its path when it has none.
        guard let name = [meta.displayName, subject].compactMap(\.self).first(where: { message.hasPrefix("\($0) ") }) else { return nil }
        let range = message.dropFirst(name.count + 1)
        if let (_, from, to) = range.wholeMatch(of: /between (-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?(?:e[+-]\d+)?|null) and (-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?(?:e[+-]\d+)?|null)/)?.output {
            let lower = number(from), upper = number(to)
            return meta.hasUnwordedLimit(lower: lower, upper: upper) ? "between \(words(lower)) and \(words(upper))" : nil
        }
        guard let (_, how, end) = range.wholeMatch(of: /(at or below|at or above|at) (-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?(?:e[+-]\d+)?|null)/)?.output else { return nil }
        let number = number(end)
        let isLimit = meta.hasUnwordedLimit(lower: how == "at or below" ? nil : number, upper: how == "at or above" ? nil : number)
        return isLimit ? "\(how) \(words(number))" : nil
    }

    /// The headline without anything known about the value: its message, or what it's about when it came without one.
    public var title: String {
        // The server's own message for a limit starts with the value's path when the value has no name.
        if message.hasPrefix("\(subject) ") { return subjectName + message.dropFirst(subject.count) }
        return message.isEmpty ? subjectName : message
    }

    fileprivate var raised: Date { (createdAt ?? timestamp).flatMap(date) ?? .distantPast }

    /// Its level and where it stands: "Warning · 2 min ago", "Alarm · silenced", "Warning · acknowledged 5 min ago".
    public func standing(now: Date) -> String {
        func ago(_ text: String?) -> String? {
            text.flatMap(date).map { BoatData.ago(seconds: now.timeIntervalSince($0)) }
        }
        if isAcknowledged { return "\(level.name) · acknowledged" + (ago(acknowledgedAt).map { " \($0)" } ?? "") }
        if isSilenced { return "\(level.name) · silenced" }
        return [level.name, ago(createdAt ?? timestamp)].compactMap(\.self).joined(separator: " · ")
    }
}

func areDifferent(_ a: String?, _ b: String?) -> Bool { a != nil && b != nil && a != b }

/// Reads a time the server sent, with or without fractions of a second.
public func date(_ text: String) -> Date? {
    (try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
        ?? (try? Date(text, strategy: .iso8601))
}

/// Everything on one boat that needs someone.
public struct BoatNotifications: Sendable {
    private var byID: [String: BoatNotification] = [:]
    /// The ones someone closed on this device, as last heard. Nothing changes on the boat.
    private var closed: [String: BoatNotification] = [:]

    public init() {}

    /// Each stays closed until it ends, gets more urgent, or is raised again.
    public var closedIDs: Set<String> { Set(closed.keys) }

    /// Closes one as someone saw it, which says nothing about one heard since. The screen is behind while a boat comes back.
    public mutating func close(_ seen: BoatNotification) {
        let now = byID[seen.id] ?? seen
        if now.timestamp == seen.timestamp, staysClosed(seen, as: now) { closed[seen.id] = now }
    }

    /// Starts over for a server that is about to send every one it has.
    public mutating func startOver() { byID = [:] }

    private func staysClosed(_ last: BoatNotification, as next: BoatNotification?) -> Bool {
        guard let next, !next.isAcknowledged, next.level <= last.level, !next.isAnother(than: last) else { return false }
        // After a gap, one that changed may have ended and been raised again.
        return byID[next.id] != nil || next.timestamp == last.timestamp
    }

    /// Brings the list up to date, and says whether anything in it changed.
    @discardableResult
    public mutating func apply(_ delta: Delta) -> Bool {
        var changed = false
        for update in delta.updates {
            let source = update.source.isEmpty ? nil : update.source
            for value in update.values where value.path.hasPrefix(BoatNotification.prefix) {
                let id = BoatNotification.key(value.path, source)
                let notification = BoatNotification(
                    path: value.path, value: value.value, timestamp: update.timestamp, source: source)
                if let last = closed[id] { closed[id] = staysClosed(last, as: notification) ? notification : nil }
                if byID[id] == notification { continue }
                byID[id] = notification
                changed = true
            }
        }
        return changed
    }

    /// Those nobody has acknowledged come first, then the most urgent, then the newest.
    public var ordered: [BoatNotification] { Self.inOrder(byID.values) }

    /// The most urgent one nobody has acknowledged.
    public var mostUrgent: BoatNotification? { ordered.first { !$0.isAcknowledged } }

    static func inOrder(_ notifications: some Sequence<BoatNotification>) -> [BoatNotification] {
        notifications.sorted { a, b in
            if a.isAcknowledged != b.isAcknowledged { return b.isAcknowledged }
            if a.level != b.level { return a.level > b.level }
            if a.raised != b.raised { return a.raised > b.raised }
            return inCodeOrder(a.id, b.id)
        }
    }
}
