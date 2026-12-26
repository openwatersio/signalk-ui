import Foundation

/// How hard to try to reach someone, from least to most.
public enum Attention: Int, Sendable, CaseIterable, Comparable {
    case listed, shown, asking, sounding, reachingOut

    public static func < (a: Attention, b: Attention) -> Bool { a.rawValue < b.rawValue }
}

/// How hard to try about one notification, and whether that may make a sound.
public struct Attempt: Sendable, Equatable {
    public let attention: Attention
    public let makesSound: Bool

    public init(_ attention: Attention, makesSound: Bool) {
        self.attention = attention
        self.makesSound = makesSound
    }

    /// The same for a device that can't answer: one that arrives once, and never insists.
    public var plain: Attempt { Attempt(min(attention, .shown), makesSound: makesSound) }
}

extension UrgentLevel {
    /// Where it starts and climbs to, with the seconds nobody has answered for.
    fileprivate var steps: [(after: TimeInterval, attention: Attention)] {
        switch self {
        case .alert: [(0, .shown)]
        case .warn: [(0, .shown), (60, .asking), (300, .sounding)]
        case .alarm: [(0, .sounding), (60, .reachingOut)]
        case .emergency: [(0, .reachingOut)]
        }
    }
}

extension BoatNotification {
    /// Signal K never lets an emergency be silenced, whatever an instrument's own status says.
    fileprivate var isAnswered: Bool { isAcknowledged || isSilenced && level != .emergency }

    /// How hard to try, so many seconds after its climb started.
    func attempt(after seconds: TimeInterval) -> Attempt {
        if isAcknowledged { return Attempt(.listed, makesSound: false) }
        // Nothing takes the sound off an emergency but an answer.
        guard level == .emergency || hasSound && !isSilenced else { return Attempt(.shown, makesSound: false) }
        let steps = level.steps
        return Attempt((steps.last { seconds >= $0.after } ?? steps[0]).attention, makesSound: true)
    }
}

/// When each notification's climb started on this device. See docs/specs/notifications.md#the-clock.
public struct Climbs: Sendable, Equatable {
    private struct Climb: Equatable {
        var level: UrgentLevel
        var isAnswered: Bool
        /// When it started, by this device's clock.
        var since: Date
        /// When the server last said it was raised, by the boat's clock.
        var says: String?
        /// Set while it isn't listed.
        var gone: Gone?
    }

    private struct Gone: Equatable {
        /// When to forget it.
        var until: Date
        /// It may only be missing because the connection opened again.
        var isAway: Bool
    }

    private var byID: [String: Climb] = [:]

    /// A value that hovers at its limit ends and starts its notification over and over.
    private static let hover: TimeInterval = 60
    /// After Signal K was away it sends everything again, and an instrument can take a while to repeat itself.
    private static let back: TimeInterval = 5 * 60

    public init() {}

    /// Brings the climbs up to date with what is listed. A climb starts when the notification was raised, if the server
    /// says so, and otherwise when this device first saw it.
    ///
    /// - Parameters:
    ///   - boatAhead: How far the boat's clock is ahead of this device's. A boat's computer can be days out until it has GPS.
    ///   - cameBack: The connection has just opened, which empties the list.
    public mutating func follow(_ listed: [BoatNotification], now: Date, boatAhead: TimeInterval = 0, cameBack: Bool = false) {
        let before = byID
        byID = [:]
        for n in listed {
            let last = before[n.id].flatMap { climb in climb.gone.map { $0.until <= now } == true ? nil : climb }
            // An answer only goes when the priority changes, it ends or the server restarts, and then nobody has been asked yet.
            let goesOn = last.map { $0.level == n.level && (n.isAnswered || !$0.isAnswered) } ?? false
            // Only a limit's timestamp says when it was raised, since a source that repeats itself sends a new one each time.
            let changedAt = n.isFromLimit ? n.timestamp : nil
            let says = n.createdAt ?? changedAt
            if goesOn, let last, last.isAnswered == n.isAnswered, last.says == says, last.gone == nil {
                byID[n.id] = last
                continue
            }
            // A created time says when it was first raised, and not when its priority changed or its answer was forgotten.
            let time = (last != nil && !goesOn ? changedAt : says).flatMap(date)
            // One no later than the last is from before the change, or from a boat whose clock went back when it restarted.
            let isLater = last.map { last in
                if let time, let said = last.says.flatMap(date) { time > said } else { false }
            } ?? true
            // While the connection was away it may have ended and been raised again, which only a later time gives away.
            let isSame = goesOn && !(last?.gone?.isAway == true && isLater)
            let raised = isLater ? time?.addingTimeInterval(-boatAhead) : nil
            byID[n.id] = Climb(
                level: n.level, isAnswered: n.isAnswered, since: isSame ? last!.since : min(raised ?? now, now), says: says)
        }
        for (id, var last) in before where byID[id] == nil {
            // One that ended may only be a value that hovers at its limit.
            let gone = last.gone ?? Gone(until: now + (cameBack ? Self.back : Self.hover), isAway: cameBack)
            last.gone = gone
            if gone.until > now { byID[id] = last }
        }
    }

    func since(_ notification: BoatNotification) -> Date? { byID[notification.id]?.since }

    public func attempt(_ notification: BoatNotification, at now: Date) -> Attempt {
        notification.attempt(after: now.timeIntervalSince(since(notification) ?? now))
    }

    /// When to try harder, if nobody answers.
    public func nextStep(_ notification: BoatNotification, after now: Date) -> Date? {
        guard let since = since(notification), attempt(notification, at: now).makesSound else { return nil }
        return notification.level.steps.map { since + $0.after }.first { $0 > now }
    }
}
