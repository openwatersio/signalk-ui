plugins { alias(libs.plugins.kotlin.jvm) }

kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }
java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }

dependencies {
    api(libs.serialization.json)
    testImplementation(libs.junit)
}

tasks.test {
    val contract = rootProject.layout.projectDirectory.dir("contract")
    inputs.dir(contract)
    systemProperty("contract", contract.asFile.path)
}
