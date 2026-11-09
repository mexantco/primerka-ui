package ru.primerka.referrer

import android.content.Context
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import java.util.concurrent.atomic.AtomicBoolean

/** Google Play Install Referrer: параметр ссылки `referrer`. */
object GooglePlayReferrer {
  fun fetch(context: Context, done: (String?) -> Unit) {
    val answered = AtomicBoolean(false)
    fun finish(value: String?) {
      if (answered.compareAndSet(false, true)) done(value)
    }

    try {
      val client = InstallReferrerClient.newBuilder(context).build()
      client.startConnection(object : InstallReferrerStateListener {
        override fun onInstallReferrerSetupFinished(responseCode: Int) {
          val value = try {
            if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
              client.installReferrer?.installReferrer
            } else {
              null
            }
          } catch (e: Throwable) {
            null
          }
          try {
            client.endConnection()
          } catch (e: Throwable) {
            // соединение могло не открыться — не наша проблема
          }
          finish(value)
        }

        override fun onInstallReferrerServiceDisconnected() {
          finish(null)
        }
      })
    } catch (e: Throwable) {
      finish(null)
    }
  }
}
