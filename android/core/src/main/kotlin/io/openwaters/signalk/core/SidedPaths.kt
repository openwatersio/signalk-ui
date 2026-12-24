// Generated from src/data/metadata.json by scripts/tokens.mjs. Change it there.
package io.openwaters.signalk.core

/** The angles whose usual range runs either side of zero. A `*` stands for one part of a path. */
internal val sidedPaths = listOf(
    "environment.wind.angleApparent",
    "environment.wind.angleTrueGround",
    "environment.wind.angleTrueWater",
    "design.keel.angle",
    "navigation.attitude.roll",
    "propulsion.*.drive.thrustAngle",
    "steering.autopilot.target.windAngleApparent",
    "steering.autopilot.target.windAngleTrue",
    "steering.rudderAngle",
    "steering.rudderAngleTarget",
)
