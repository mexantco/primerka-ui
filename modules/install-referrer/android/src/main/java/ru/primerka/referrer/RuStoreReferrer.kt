package ru.primerka.referrer

import android.content.Context
import ru.rustore.sdk.install.referrer.InstallReferrerClient
import java.util.concurrent.atomic.AtomicBoolean

/**
 * RuStore Install Referrer: значение параметра `referrerId` (или `referrer`) из ссылки.
 *
 * Вызываем `getInstallReferrerV2()` — это рекомендованный способ в актуальном SDK: он же
 * отдаёт признак источника и переживает повторные чтения (в RuStore 11 значение живёт 90 дней).
 * Если перехода по ссылке не было или срок истёк, результат приходит `null`.
 *
 * Ошибки приходят в `addOnFailureListener` — в том числе «RuStore не установлен». Отдельно
 * их разбирать не нужно: любая из них для нас значит «значения нет», и ход переходит
 * Google Play.
 */
object RuStoreReferrer {
  fun fetch(context: Context, done: (String?) -> Unit) {
    val answered = AtomicBoolean(false)
    fun finish(value: String?) {
      if (answered.compareAndSet(false, true)) done(value)
    }

    try {
      InstallReferrerClient(context)
        .getInstallReferrerV2()
        .addOnSuccessListener { result ->
          finish(result?.installReferrer?.takeIf { it.isNotBlank() })
        }
        .addOnFailureListener { finish(null) }
    } catch (e: Throwable) {
      finish(null)
    }
  }
}
