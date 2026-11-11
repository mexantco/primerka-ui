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

      // Сначала RuStore: если приложение поставлено оттуда, сервис Play про эту
      // установку ничего не знает и вернёт пусто. Но частый и обратный случай —
      // RuStore на телефоне есть, а ставили из Play, — поэтому смотрим на значение,
      // а не на то, что RuStore вообще ответил.
      RuStoreReferrer.fetch(context) { rustoreValue ->
        if (!rustoreValue.isNullOrBlank()) {
          answer("rustore", rustoreValue)
        } else {
          GooglePlayReferrer.fetch(context) { googleValue ->
            answer("google", googleValue)
          }
        }
      }
    }
  }
}
