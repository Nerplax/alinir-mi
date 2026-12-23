import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({config}:ConfigContext):ExpoConfig=>{
  const projectId=process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const googleServicesFile=process.env.ALINIR_GOOGLE_SERVICES_FILE;
  const localTest=process.env.ALINIR_ANDROID_LOCAL_TEST==='1';
  const crashTest=localTest&&process.env.ALINIR_ANDROID_CRASH_TEST==='1';
  if(crashTest&&!googleServicesFile)throw new Error('Crashlytics test requires the Android Firebase configuration.');
  return {
    ...config,
    extra:{...config.extra,
      ...(projectId&&{eas:{...config.extra?.eas,projectId}}),
      ...(googleServicesFile&&{androidCrashReports:true}),
      ...(crashTest&&{androidCrashTest:true}),
    },
    ...(crashTest&&{name:'Alınır mı? Çökme Testi',version:'0.1.10'}),
    ...(googleServicesFile&&{plugins:[...(config.plugins??[]),'./modules/android-crash-reports/withCrashlytics.cjs']}),
    android:{
      ...config.android,
      ...(localTest&&{package:'com.alinirmi.app.localtest'}),
      ...(crashTest&&{versionCode:11}),
      ...(googleServicesFile&&{googleServicesFile}),
    },
  };
};
