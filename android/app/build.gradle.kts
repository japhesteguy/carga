import javax.inject.Inject

plugins {
    id("com.android.application")
}

/** The screens live in the root of the repository. They are copied here at build time, never kept twice. */
abstract class CopyWeb : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val web: ConfigurableFileCollection

    @get:Internal
    abstract val root: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            from(root.file("index.html"))
            for (folder in listOf("css", "js", "icons")) from(root.dir(folder)) { into(folder) }
            from(root.dir("data")) { into("data"); include("*.json") }
            into(output)
        }
    }
}

val copyWeb = tasks.register<CopyWeb>("copyWeb") {
    val repository = layout.projectDirectory.dir("../..")
    root.set(repository)
    web.from(listOf("index.html", "css", "js", "icons", "data").map { repository.dir(it) })
}

android {
    namespace = "io.github.japhesteguy.carga"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    testBuildType = "release"

    defaultConfig {
        applicationId = "io.github.japhesteguy.carga.test"
        minSdk = 29
        targetSdk = 36
        versionCode = providers.gradleProperty("versionCode").orNull?.toInt() ?: 1
        versionName = "0.1.$versionCode"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        // A test key, public on purpose: every build must have the same one, or Android refuses to update the app.
        // The public app gets its own id and a private key.
        create("test") {
            storeFile = file("../test.keystore")
            storePassword = "carga-test"
            keyAlias = "carga-test"
            keyPassword = "carga-test"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("test")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions.unitTests.isIncludeAndroidResources = true
}

androidComponents {
    beforeVariants(selector().withBuildType("debug")) { it.enable = false } // one kind of build is enough
    onVariants { it.sources.assets?.addGeneratedSourceDirectory(copyWeb, CopyWeb::output) }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.19")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
