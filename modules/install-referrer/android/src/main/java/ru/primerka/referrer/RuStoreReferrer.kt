package ru.primerka.referrer

import android.content.Context
import java.util.concurrent.atomic.AtomicBoolean

/**
 * RuStore Install Referrer: параметр ссылки `referrerId`.
 *
 * Значение читаем через рефлексию: разные версии SDK называют поле по-разному
 * (`referrerId`, `installReferrer`, `referrer`), а привязываться к точному имени
 * свойства в чужой библиотеке — значит ломаться на каждом её обновлении.
 *
 * Если RuStore на устройстве нет, возвращаем null и передаём ход Google Play.
 */
object RuStoreReferrer {
  private const val RUSTORE_PACKAGE = "ru.vk.store"

  fun fetch(context: Context, done: (String?, String?) -> Unit) {
    val answered = AtomicBoolean(false)
    fun finish(store: String?, value: String?) {
      if (answered.compareAndSet(false, true)) done(store, value)
    }

    if (!isInstalled(context, RUSTORE_PACKAGE)) {
      finish(null, null)
      return
    }

    try {
      val client = ru.rustore.sdk.installreferrer.InstallReferrerClient(context)
      client.getInstallReferrer().addOnCompleteListener { task ->
        val value = try {
          val result = task.result
          readStringProperty(result, "referrerId")
            ?: readStringProperty(result, "installReferrer")
            ?: readStringProperty(result, "referrer")
        } catch (e: Throwable) {
          null
        }
        finish("rustore", value)
      }
    } catch (e: Throwable) {
      finish(null, null)
    }
  }

  private fun isInstalled(context: Context, packageName: String): Boolean =
    try {
      context.packageManager.getPackageInfo(packageName, 0)
      true
    } catch (e: Throwable) {
      false
    }

  /** Достать строку из объекта: сначала геттер, потом поле. */
  private fun readStringProperty(target: Any?, name: String): String? {
    if (target == null) return null
    val cls = target.javaClass
    val getter = "get" + name.replaceFirstChar { it.uppercase() }
    try {
      cls.methods.firstOrNull { it.name.equals(getter, true) && it.parameterCount == 0 }
        ?.invoke(target)
        ?.let { return it as? String }
    } catch (e: Throwable) {
      // пробуем поле ниже
    }
    try {
      cls.fields.firstOrNull { it.name.equals(name, true) }
        ?.get(target)
        ?.let { return it as? String }
    } catch (e: Throwable) {
      // значения нет
    }
    return null
  }
}
