plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Chave fixa de assinatura (vem dos segredos do GitHub). Sem ela, usa a chave de debug padrão.
val caminhoChave: String? = System.getenv("KEYSTORE_PATH")

android {
    namespace = "br.org.fspss.localizaacs"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.org.fspss.localizaacs"
        minSdk = 26          // Android 8.0
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0"

        val api = (project.findProperty("TABLET_API_URL") as String?) ?: ""
        buildConfigField("String", "TABLET_API_URL", "\"$api\"")
    }

    signingConfigs {
        if (caminhoChave != null) {
            create("fixa") {
                storeFile = file(caminhoChave)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = "localizaacs"
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (caminhoChave != null) signingConfig = signingConfigs.getByName("fixa")
        }
    }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.gms:play-services-location:21.3.0")

    val camerax = "1.4.1"
    implementation("androidx.camera:camera-core:$camerax")
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")
    implementation("androidx.camera:camera-view:$camerax")
}
