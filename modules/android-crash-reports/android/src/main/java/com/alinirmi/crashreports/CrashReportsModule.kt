package com.alinirmi.crashreports

import android.os.Handler
import android.os.Looper
import com.google.firebase.crashlytics.FirebaseCrashlytics
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CrashReportsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AlinirCrashReports")

    AsyncFunction("handlePendingReports") { send: Boolean, promise: Promise ->
      val crashlytics = FirebaseCrashlytics.getInstance()
      crashlytics.checkForUnsentReports().addOnCompleteListener { task ->
        if (!task.isSuccessful) {
          promise.reject("ERR_CRASH_REPORTS", "Could not check pending crash reports", task.exception)
        } else {
          if (task.result == true) {
            if (send) crashlytics.sendUnsentReports() else crashlytics.deleteUnsentReports()
          }
          promise.resolve(null)
        }
      }
    }

    Function("discardReports") {
      FirebaseCrashlytics.getInstance().deleteUnsentReports()
    }

    Function("triggerTestCrash") {
      if (appContext.reactContext?.packageName == "com.alinirmi.app.localtest") {
        Handler(Looper.getMainLooper()).post {
          throw IllegalStateException("Alinir Mi Crashlytics test")
        }
      }
    }
  }
}
