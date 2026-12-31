plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appVersionName = (findProperty("versionName") as String?)?.removePrefix("v") ?: "1.0.0"
val appVersionCode = (findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
val githubRepo = (findProperty("githubRepo") as String?) ?: "kbarni05/haziszabaly"

android {
    namespace = "hu.haziszabaly.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "hu.haziszabaly.app"
        minSdk = 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName

        buildConfigField("String", "GITHUB_REPO", "\"$githubRepo\"")
    }

    signingConfigs {
        val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
        val ksPass = System.getenv("ANDROID_KEYSTORE_PASS")
        val kAlias = System.getenv("ANDROID_KEY_ALIAS")
        val kPass = System.getenv("ANDROID_KEY_PASS")
        if (!ksPath.isNullOrBlank() && file(ksPath).exists() && !ksPass.isNullOrBlank()) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = ksPass
                keyAlias = kAlias ?: "haziszabaly"
                keyPassword = kPass ?: ksPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            val relSigning = signingConfigs.findByName("release")
            signingConfig = relSigning ?: signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/INDEX.LIST",
                "META-INF/io.netty.versions.properties",
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*"
            )
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    // Embedded LAN HTTP + WebSocket server (runs all 4 games natively on the phone!)
    implementation("io.ktor:ktor-server-core:2.3.12")
    implementation("io.ktor:ktor-server-cio:2.3.12")
    implementation("io.ktor:ktor-server-websockets:2.3.12")

    // Crisp offline QR code SVG generation
    implementation("com.google.zxing:core:3.5.3")
}
