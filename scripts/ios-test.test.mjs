import { describe, expect, it } from 'vitest'
import { leftOver, testsIn } from './ios-test.mjs'

describe('naming an iPhone test', () => {
  it('finds each test and the class it is in', () => {
    const swift = `
      final class AppTests: XCTestCase {
        override func setUp() async throws {}
        @MainActor func testTwoBoats() {}
        @MainActor func testAnswering() async throws {}
        private func tested(_ it: String) {}
      }
      private final class Way: Sendable {}
      final class OtherTests: XCTestCase { func testMore() {} }`
    expect([...testsIn(swift)]).toEqual([
      ['testTwoBoats', 'SignalKUITests/AppTests/testTwoBoats'],
      ['testAnswering', 'SignalKUITests/AppTests/testAnswering'],
      ['testMore', 'SignalKUITests/OtherTests/testMore']
    ])
  })
})

describe('simulators left behind', () => {
  it('are those whose run has ended, and nobody else’s', () => {
    const [ended, running, someones] = ['signalk-ui test 10', 'signalk-ui test 20', 'iPhone 18 Pro'].map((name) => ({
      name
    }))
    expect(leftOver([ended, running, someones], (pid) => pid === 20)).toEqual([ended])
  })
})
