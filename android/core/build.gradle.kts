plugins { alias(libs.plugins.kotlin.jvm) }

kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }
java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }

// The starter set is read where it is, so the copy the web's commit gave is the only one.
sourceSets.main {
    resources {
        srcDir(rootProject.layout.projectDirectory.dir("contract"))
        include("starter-set.md")
    }
}

dependencies {
    api(libs.serialization.json)
    testImplementation(libs.junit)
}

tasks.test {
    val contract = rootProject.layout.projectDirectory.dir("contract")
    inputs.dir(contract)
    systemProperty("contract", contract.asFile.path)
    // What the web UI saves on the server, which the web's tests and both apps read where it is, with no copy.
    val saved = rootProject.layout.projectDirectory.dir("../test/contract/saved")
    inputs.dir(saved)
    systemProperty("saved", saved.asFile.path)
}
