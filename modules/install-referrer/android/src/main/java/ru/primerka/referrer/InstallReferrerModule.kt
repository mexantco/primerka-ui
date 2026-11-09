package ru.primerka.referrer

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Код приглашения, который магазин приложений передал при установке.
 *
 * RuStore отдаёт его через свой SDK (параметр ссылки `referrerId`), Google Play —
 * через Install Referrer Library (параметр `referrer`). Значение доступно один раз,
 * поэтому JS-сторона сразу сохраняет его на устройстве и держит до регистрации.
 */
class InstallReferrerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("InstallReferrer")

    AsyncFunction("getReferrer") { promise: Promise ->
      val answered = AtomicBoolean(false)
      fun answer(store: String?, value: String?) {
        if (answered.compareAndSet(false, true)) {
          promise.resolve(mapOf("store" to store, "value" to value))
        }
      }

      val context = appContext.reactContext
      if (context == null) {
        answer(null, null)
        return@AsyncFunction
      }

      // Сначала RuStore: если приложение поставлено оттуда, Play-сервис про эту
      // установку ничего не знает и вернёт пусто.
      RuStoreReferrer.fetch(context) { store, value ->
        if (store != null) {
          answer(store, value)
        } else {
          GooglePlayReferrer.fetch(context) { googleValue ->
            answer("google", googleValue)
          }
        }
      }
    }
  }
}
