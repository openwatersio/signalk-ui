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
    /// Whether someone can end it here. Signal K allows that only for one raised through its notifications API.
    public let canClear: Bool

    /// Tells it from every other one on this boat.
    public var id: String { Self.key(path, source) }

    /// Whether it was raised apart from another at the same place. Most keep one id for good and carry no time, and don't show it.
    public func isAnother(than last: BoatNotification) -> Bool {
        areDifferent(serverID, last.serverID) || areDifferent(createdAt, last.createdAt)
    }

    static let prefix = "notifications."
    /// Signal K's own business, such as someone asking for access. Admins see it from what the server tells them directly.
    private static let housekeeping = ["notifications.security.", "notifications.server."]

    static func key(_ path: String, _ source: String?) -> String { "\(path) \(source ?? "")" }

    /// How urgent a state is, or nothing when it's fine. Signal K passes on whatever a plugin sends, so one it doesn't have a
    /// name for counts as a warning: something is wrong, and nobody knows how badly.
    private static func level(of state: String) -> UrgentLevel? {
        let name = state.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if ["", "normal", "nominal"].contains(name) { return nil }
        return UrgentLevel(rawValue: name) ?? .warn
    }

    /// Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or one without a state.
    public init?(path: String, value: JSON, timestamp: String? = nil, source: String? = nil) {
        guard path.hasPrefix(Self.prefix), !Self.housekeeping.contains(where: path.hasPrefix),
            let level = value["state"]?.string.flatMap(Self.level(of:))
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
        // The server leaves both of its own flags on after an answer, and refuses to silence an emergency. An alert only chimes once.
        let isOpen = serverID != nil && !isAcknowledged
        canSilence = isOpen && status?["canSilence"]?.bool == true && hasSound && !isSilenced && (level == .warn || level == .alarm)
        canAcknowledge = isOpen && status?["canAcknowledge"]?.bool == true
        // Clearing can't be undone, so one that still waits for someone has to be acknowledged first.
        canClear = serverID != nil && status?["canClear"]?.bool == true && isAcknowledged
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

    /// What it's about, in words: "Depth below transducer", or "Man overboard".
    public var subjectName: String { Self.known[subject] ?? spokenName(subject) }

    /// Whether it's about something with a name of its own, which no metadata adds to.
    public var isKnown: Bool { Self.known[subject] != nil }

    /// Whether an alert can wait a moment for what is known about the value, since it says more then. An emergency never does.
    public var waitsForWords: Bool { level != .emergency && !isKnown && (isFromLimit || message.isEmpty) }

    /// What it's about, by the name stored for the value when there is one.
    public func subjectName(about meta: Meta?) -> String { (isKnown ? nil : meta?.displayName) ?? subjectName }

    /// The headline for someone who sees the value as its metadata says: the limit it passed, its message, or what it's about.
    public func title(about meta: Meta?) -> String {
        if let sentence = meta.flatMap(limitSentence) { return sentence }
        return message.isEmpty ? subjectName(about: meta) : message
    }

    /// Whether the server raised it because a value passed a limit.
    public var isFromLimit: Bool { source == "self.notificationhandler" }

    /// Our own sentence for a limit, in the units the person sees. Nothing when the message isn't certainly the server's.
    private func limitSentence(_ meta: Meta) -> String? {
        guard isFromLimit else { return nil }
        let limits = (meta.fields["zones"]?.array ?? []).filter { $0["state"]?.string == level.rawValue }
        guard !limits.contains(where: { $0["message"]?.string?.trimmed == message }) else { return nil }
        let given = meta.displayName?.trimmed ?? ""
        for limit in limits where (limit["message"]?.string ?? "").isEmpty {
            let ends = [limit["lower"], limit["upper"]]
            // The server takes an end stored as null for zero, so only one left out is open, and its sentence is kept.
            guard ends.allSatisfy({ $0 == nil || $0?.number != nil }) else { continue }
            func sentence(_ name: String, _ words: (Double) -> String) -> String {
                switch (ends[0]?.number, ends[1]?.number) {
                case (nil, nil): name
                case (nil, let upper?): "\(name) at or below \(words(upper))"
                case (let lower?, nil): "\(name) at or above \(words(lower))"
                case (let lower?, let upper?): lower == upper ? "\(name) at \(words(lower))" : "\(name) between \(words(lower)) and \(words(upper))"
                }
            }
            if sentence(meta.displayName ?? subject, plain).trimmed == message {
                return sentence(given.isEmpty ? spokenName(subject) : given) { BoatData.limitText($0, meta, path: subject) }
            }
        }
        return nil
    }

    /// The headline without anything known about the value: its message, or what it's about when it came without one.
    public var title: String { title(about: nil) }

    fileprivate var raised: Date { (createdAt ?? timestamp).flatMap(date) ?? .distantPast }

    /// Its level and where it stands: "Warning · 2 min ago", "Alarm · silenced", "Warning · acknowledged 5 min ago".
    public func standing(now: Date) -> String {
        func ago(_ text: String?) -> String? {
            text.flatMap(date).map { BoatData.ago(seconds: now.timeIntervalSince($0)) }
        }
        if isAcknowledged { return "\(level.name) · acknowledged" + (ago(acknowledgedAt).map { " \($0)" } ?? "") }
        // Signal K never lets an emergency be silenced, whatever an instrument's own status says.
        if isSilenced, level != .emergency { return "\(level.name) · silenced" }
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

private extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
