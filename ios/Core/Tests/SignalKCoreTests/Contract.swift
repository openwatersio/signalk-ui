import Foundation
import Testing

@testable import SignalKCore

/// One case from a file in ios/contract, which holds the web's cases at the commit this app matches.
struct Case: CustomTestStringConvertible, Sendable {
    let json: JSON
    let testDescription: String

    subscript(key: String) -> JSON? { json[key] }
    var expected: JSON { json["expected"] ?? .null }
    func string(_ key: String) -> String { json[key]!.string! }
    func number(_ key: String) -> Double { json[key]!.number! }
    func paths(_ key: String) -> [String] { json[key]!.array!.map { $0.string! } }

    static let folder = URL(filePath: #filePath).appending(path: "../../../../contract").standardized

    static func contract(_ file: String) -> JSON {
        try! JSON.parse(Data(contentsOf: folder.appending(path: "\(file).json")))
    }

    static func all(_ file: String, _ list: String) -> [Case] {
        contract(file)[list]!.array!.enumerated().map { index, json in
            Case(json: json, testDescription: json["name"]?.string ?? "\(list) \(index): \(json.text.prefix(80))")
        }
    }
}

/// Checks the fields the expected value has, and passes over any others the actual value has.
func expectMatch(_ actual: JSON, _ expected: JSON, _ path: String = "", sourceLocation: SourceLocation = #_sourceLocation) {
    guard let fields = expected.object, let object = actual.object else {
        #expect(actual == expected, "at \(path)", sourceLocation: sourceLocation)
        return
    }
    for (key, value) in fields.entries {
        expectMatch(object[key] ?? .null, value, "\(path).\(key)", sourceLocation: sourceLocation)
    }
    if path.hasSuffix(".values") {
        #expect(Set(object.keys) == Set(fields.keys), "sources at \(path)", sourceLocation: sourceLocation)
    }
}

func object(_ fields: KeyValuePairs<String, JSON?>) -> JSON {
    var object = JSON.Object()
    for (key, value) in fields { if let value { object[key] = value } }
    return .object(object)
}

extension JSON {
    init?(_ text: String?) {
        guard let text else { return nil }
        self = .string(text)
    }
}
