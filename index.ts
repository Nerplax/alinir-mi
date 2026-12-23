import { registerRootComponent } from 'expo';
import App from './src/shell/App';
import { handlePendingNativeCrashReports } from './src/services/nativeCrashReporting';

registerRootComponent(App);
void handlePendingNativeCrashReports().catch(()=>{});
