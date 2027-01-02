plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.compose)
}

android {
    // Permanent: Google Play never lets an app's ID change.
    namespace = "io.openwaters.signalk"
    // Compose needs 37.1 or later to compile. What the app is built to run on is targetSdk.
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "io.openwaters.signalk"
        minSdk = 26
        targetSdk = 37
        // Google Play takes each code once, so the nightly gives every upload its own.
        versionCode = providers.gradleProperty("versionCode").map { it.toInt() }.getOrElse(1)
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes.getByName("release") {
        isMinifyEnabled = true
        isShrinkResources = true
        proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
    }
    buildFeatures { compose = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    // Tests can put a page on a made-up screen, with the app's own icons and words.
    testOptions.unitTests.isIncludeAndroidResources = true
    lint {
        warningsAsErrors = true
        // A new release of a dependency shouldn't fail a build that didn't change.
        disable += listOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
        // Asks to move the icon out of mipmap-anydpi-v26, but the resource linker only finds it there.
        disable += "ObsoleteSdkInt"
    }
}

dependencies {
    implementation(project(":server"))
    implementation(platform(libs.compose.bom))
    implementation(libs.activity.compose)
    implementation(libs.material3)
    implementation(libs.material3.navigation.suite)
    implementation(libs.navigation3)
    implementation(libs.lifecycle.compose)
    implementation(libs.lifecycle.process)
    implementation(libs.coroutines.android)
    implementation(libs.webkit)
    implementation(libs.coil.compose)
    implementation(libs.coil.okhttp)
    implementation(libs.coil.svg)
    testImplementation(libs.junit)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.mockwebserver)
    testImplementation(libs.okhttp.tls)
    debugImplementation(libs.compose.test.manifest)
    // Tests that need a phone or an emulator: what Android itself does with a page.
    androidTestImplementation(libs.junit)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.test)
    androidTestImplementation(libs.android.test.runner)
}

kotlin { compilerOptions { allWarningsAsErrors = true } }
