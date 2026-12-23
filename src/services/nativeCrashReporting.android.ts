import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { requireOptionalNativeModule } from 'expo';

const reporter=requireOptionalNativeModule<{
  handlePendingReports: (send:boolean)=>Promise<void>;
  discardReports: ()=>void;
  triggerTestCrash: ()=>void;
}>('AlinirCrashReports');

const preferenceKey='android-native-crash-reporting';
export const nativeCrashReportsAvailable=!!reporter&&Constants.executionEnvironment!==ExecutionEnvironment.StoreClient
  &&Constants.expoConfig?.extra?.androidCrashReports===true;
export const nativeCrashTestAvailable=nativeCrashReportsAvailable&&Constants.expoConfig?.extra?.androidCrashTest===true;

export async function readNativeCrashPreference() {
  return nativeCrashReportsAvailable&&await SecureStore.getItemAsync(preferenceKey)==='enabled';
}

export async function saveNativeCrashPreference(enabled:boolean) {
  if(!nativeCrashReportsAvailable)return;
  if(enabled)await SecureStore.setItemAsync(preferenceKey,'enabled');
  else {
    await SecureStore.deleteItemAsync(preferenceKey);
    reporter?.discardReports();
  }
}

export async function handlePendingNativeCrashReports() {
  if(!nativeCrashReportsAvailable)return;
  await reporter?.handlePendingReports(await readNativeCrashPreference());
}

export function triggerNativeTestCrash() {
  if(nativeCrashTestAvailable)reporter?.triggerTestCrash();
}
