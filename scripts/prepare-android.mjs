import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {androidVersionFromPackageVersion} from './android-version.mjs';
import {prepareAndroidVoice} from './android/prepare-voice.mjs';

const manifestPath='android/app/src/main/AndroidManifest.xml';
const networkConfigPath='android/app/src/main/res/xml/humanale_network_security_config.xml';
const buildGradlePath='android/app/build.gradle';
let manifest=await readFile(manifestPath,'utf8');
let buildGradle=await readFile(buildGradlePath,'utf8');
const packageJson=JSON.parse(await readFile('package.json','utf8'));
const {versionName,versionCode}=androidVersionFromPackageVersion(packageJson.version);

const permissions=[
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'
];

for(const permission of permissions){
  if(!manifest.includes(permission)){
    manifest=manifest.replace('<application',permission+'\n    <application');
  }
}

const cameraFeature='<uses-feature android:name="android.hardware.camera.any" android:required="false" />';
if(!manifest.includes(cameraFeature)){
  manifest=manifest.replace('<application',cameraFeature+'\n    <application');
}

manifest=manifest.replace(/<application\b[^>]*>/,tag=>tag.includes('android:screenOrientation=')?tag:
  tag.replace(/android:theme="@style\/AppTheme"/,'android:theme="@style/AppTheme" android:screenOrientation="unspecified"'));

// Android 11 package visibility for installed local TextToSpeech services.
if(!manifest.includes('android.intent.action.TTS_SERVICE')){
  const query='<intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>';
  manifest=manifest.includes('</queries>')?manifest.replace('</queries>',query+'\n    </queries>'):
    manifest.replace('</manifest>','    <queries>'+query+'</queries>\n</manifest>');
}

if(!/versionCode\s+\d+/.test(buildGradle)||!/versionName\s+["'][^"']+["']/.test(buildGradle)){
  throw new Error('Metadata versi Android tidak ditemukan di android/app/build.gradle.');
}
buildGradle=buildGradle
  .replace(/versionCode\s+\d+/,`versionCode ${versionCode}`)
  .replace(/versionName\s+["'][^"']+["']/,`versionName "${versionName}"`);

await mkdir('android/app/src/main/res/xml',{recursive:true});
await writeFile(networkConfigPath,`<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`);
manifest=manifest.replace(/<application\b[^>]*>/,tag=>{
  let next=tag;
  if(!next.includes('android:screenOrientation='))next=next.replace('android:theme="@style/AppTheme"','android:theme="@style/AppTheme" android:screenOrientation="unspecified"');
  if(!next.includes('android:networkSecurityConfig='))next=next.replace('<application','<application android:networkSecurityConfig="@xml/humanale_network_security_config"');
  return next;
});
await writeFile(manifestPath,manifest);
await writeFile(buildGradlePath,buildGradle);
await prepareAndroidVoice();
console.log(`Android project prepared for HumanALE ${versionName} (${versionCode}) with camera/microphone/network access.`);
