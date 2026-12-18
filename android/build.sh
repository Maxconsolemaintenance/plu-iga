#!/bin/bash
# Compilation Android normale : aapt2, javac, d8, zipalign, apksigner.
# Le dex est ajouté avec aapt (outil du SDK), puis aligné et signé.
# On ne réouvre pas un APK déjà publié pour y réinjecter des fichiers.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-/tmp/android-sdk}"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
BUILD="$ROOT/android/build"
APP="$ROOT/android/app/src/main"
ASSETS="$BUILD/assets"
OUT="$BUILD/PLU-IGA-9-unsigned.apk"
ALIGNED="$BUILD/PLU-IGA-9-aligned.apk"
KEYSTORE="${PLU_KEYSTORE:-/opt/cursor/artifacts/plu-iga-v9.keystore}"
KEYPASS_FILE="${PLU_KEYPASS_FILE:-/opt/cursor/artifacts/plu-iga-v9-keystore-password.txt}"
ALIAS="plu-iga"

rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/gen" "$ASSETS" "$BUILD/compiled" "$(dirname "$KEYSTORE")"

copy() { mkdir -p "$(dirname "$ASSETS/$2")"; cp -a "$1" "$ASSETS/$2"; }
copy "$ROOT/IGA_PLU.html" "IGA_PLU.html"
copy "$ROOT/plu_data.json" "plu_data.json"
copy "$ROOT/plu-v9-core.js" "plu-v9-core.js"
copy "$ROOT/plu-v9-boot.js" "plu-v9-boot.js"
copy "$ROOT/JsBarcode.all.min.js" "JsBarcode.all.min.js"
copy "$ROOT/zxing.min.js" "zxing.min.js"
cp -a "$ROOT/sobeys-lib" "$ASSETS/sobeys-lib"
cp -a "$ROOT/images" "$ASSETS/images"

if [[ ! -f "$KEYSTORE" ]]; then
  PASS="$(openssl rand -base64 24 | tr -d '\n=+/' | cut -c1-24)"
  printf '%s' "$PASS" > "$KEYPASS_FILE"
  chmod 600 "$KEYPASS_FILE" "$KEYSTORE" 2>/dev/null || true
  keytool -genkeypair -keystore "$KEYSTORE" -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" \
    -dname "CN=PLU-IGA, OU=Fruits et legumes, O=IGA Quebec, C=CA"
  chmod 600 "$KEYSTORE" "$KEYPASS_FILE"
else
  PASS="$(cat "$KEYPASS_FILE")"
fi

"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/compiled.zip"
mkdir -p "$BUILD/compiled"
unzip -qo "$BUILD/compiled.zip" -d "$BUILD/compiled"
"$BT/aapt2" link -o "$BUILD/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  --auto-add-overlay \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code 9 \
  --version-name 9.0 \
  -A "$ASSETS" \
  "$BUILD/compiled/"*.flat

javac --release 11 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$BUILD/classes" \
  "$APP/java/com/maxconsole/pluiga/MainActivity.java"
python3 "$ROOT/android/strip_method_parameters.py" "$BUILD/classes/com/maxconsole/pluiga/"*.class
mkdir -p "$BUILD/dex"
"$BT/d8" --min-api 24 --lib "$ANDROID_JAR" --output "$BUILD/dex" "$BUILD/classes/com/maxconsole/pluiga/"*.class
cp "$BUILD/dex/classes.dex" "$BUILD/classes.dex"
cd "$BUILD"
"$BT/aapt" add -f base.apk classes.dex >/dev/null
"$BT/zipalign" -p -f 4 base.apk "$ALIGNED"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$ALIAS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
  --out "$OUT" "$ALIGNED"
"$BT/apksigner" verify --verbose --print-certs "$OUT"
cp -f "$OUT" "$ROOT/PLU-IGA-9.apk"
cp -f "$OUT" "$ROOT/PLU-IGA.apk"
cp -f "$OUT" /opt/cursor/artifacts/PLU-IGA-9.apk
echo "APK $OUT"
