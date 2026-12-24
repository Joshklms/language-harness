#!/usr/bin/env bash
# Builds android/build/language.apk with the installed Android SDK (Git Bash on Windows; no Gradle).
# Signed with this PC's Android debug key: keep ~/.android/debug.keystore, or updates won't install over the old app.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$(cygpath -m "$LOCALAPPDATA")/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-C:/Program Files/Android/Android Studio1/jbr}"
export PATH="$(cygpath "$JAVA_HOME")/bin:$PATH"
T="$SDK/build-tools/36.0.0"; JAR="$SDK/platforms/android-35/android.jar"
rm -rf build; mkdir -p build/classes
"$T/aapt2.exe" compile --dir res -o build/res.zip
"$T/aapt2.exe" link build/res.zip -I "$JAR" --manifest AndroidManifest.xml --java build/gen -o build/unsigned.apk
javac -Xlint:-options -source 11 -target 11 -classpath "$JAR" -d build/classes src/language/harness/*.java build/gen/language/harness/R.java
java -cp "$T/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$JAR" --output build build/classes/language/harness/*.class
jar -uf build/unsigned.apk -C build classes.dex
"$T/zipalign.exe" -f 4 build/unsigned.apk build/language.apk
java -jar "$T/lib/apksigner.jar" sign --ks "$(cygpath -m ~)/.android/debug.keystore" --ks-pass pass:android build/language.apk
java -jar "$T/lib/apksigner.jar" verify build/language.apk
echo "built android/build/language.apk"
